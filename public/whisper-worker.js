// Speech-to-text in the browser with Whisper (transformers.js). Free, no API key.
// Uses the GPU (WebGPU) when available — many times faster than CPU — and falls
// back to multi-threaded WASM (threads need cross-origin isolation, see next.config.ts).
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";

env.allowLocalModels = false;
if (self.crossOriginIsolated && env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
}

let asr = null;
let loadedKey = null;

async function gpuInfo() {
  try {
    if (!("gpu" in navigator)) return null;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    return { f16: adapter.features.has("shader-f16") };
  } catch {
    return null;
  }
}

/** Pick device + precision per model. */
async function plan(model) {
  if (model.includes("large")) {
    // large-v3-turbo: big encoder on the GPU (fp16), tiny 4-layer decoder → fastest + best quality.
    const gpu = await gpuInfo();
    if (!gpu || !gpu.f16) return null;
    return { device: "webgpu", dtype: { encoder_model: "fp16", decoder_model_merged: "q4" } };
  }
  // small/base: measured faster on multi-threaded CPU than on integrated GPUs
  // (their 12-layer decoders are slow on WebGPU).
  return { device: "wasm", dtype: "q8" };
}

self.onmessage = async (e) => {
  const { type, audio, model, language } = e.data || {};
  if (type === "probe") {
    const gpu = await gpuInfo();
    self.postMessage({ type: "probe", gpu: !!gpu, f16: !!gpu?.f16, threads: !!self.crossOriginIsolated });
    return;
  }
  if (type !== "transcribe") return;
  try {
    const p = await plan(model);
    if (!p) throw new Error("Is device par GPU (WebGPU fp16) nahi mila — 'Balanced' model chuno.");
    const key = `${model}|${p.device}`;
    if (!asr || loadedKey !== key) {
      asr = null;
      try {
        asr = await pipeline("automatic-speech-recognition", model, {
          device: p.device,
          dtype: p.dtype,
          progress_callback: (x) => self.postMessage({ type: "progress", data: x }),
        });
      } catch (gpuErr) {
        if (p.device !== "webgpu" || model.includes("large")) throw gpuErr;
        // GPU init failed (driver issue) → CPU fallback for small/base
        asr = await pipeline("automatic-speech-recognition", model, {
          device: "wasm",
          dtype: "q8",
          progress_callback: (x) => self.postMessage({ type: "progress", data: x }),
        });
        p.device = "wasm";
      }
      loadedKey = key;
    }
    self.postMessage({ type: "status", message: "transcribing", device: p.device });
    const opts = {
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    };
    if (language && language !== "auto") opts.language = language;
    const out = await asr(audio, opts);
    self.postMessage({ type: "result", data: out });
  } catch (err) {
    self.postMessage({ type: "error", message: String((err && err.message) || err) });
  }
};
