"use client";

import type { Segment } from "./types";

export type WhisperModel =
  | "cloud"
  | "onnx-community/whisper-large-v3-turbo"
  | "Xenova/whisper-small"
  | "Xenova/whisper-base";

export interface Capabilities {
  cloud: boolean; // GROQ_API_KEY configured on the server
  gpu: boolean;
  f16: boolean;
  threads: boolean;
}

/** What this device + deployment can do, to pick the fastest good model. */
export async function probeCapabilities(): Promise<Capabilities> {
  const cloudP = fetch("/api/transcribe")
    .then((r) => (r.ok ? r.json() : { cloud: false }))
    .then((j) => !!j.cloud)
    .catch(() => false);
  const local = await new Promise<{ gpu: boolean; f16: boolean; threads: boolean }>((resolve) => {
    if (!worker) worker = new Worker("/whisper-worker.js", { type: "module" });
    const w = worker;
    const t = setTimeout(() => resolve({ gpu: false, f16: false, threads: false }), 4000);
    w.onmessage = (e) => {
      if (e.data?.type === "probe") {
        clearTimeout(t);
        resolve({ gpu: e.data.gpu, f16: e.data.f16, threads: e.data.threads });
      }
    };
    w.postMessage({ type: "probe" });
  });
  return { cloud: await cloudP, ...local };
}

/** Cloud transcription (Groq whisper-large-v3) via our /api/transcribe route. */
export async function transcribeCloud(mp3: Blob, duration: number, language: string): Promise<Segment[]> {
  const fd = new FormData();
  fd.append("file", mp3, "audio.mp3");
  fd.append("language", language);
  const r = await fetch("/api/transcribe", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Cloud transcription failed (${r.status})`);
  return sanitize(
    (j.segments as Segment[]).map((s) => ({ start: s.start, end: s.end, text: s.text.trim() })).filter((s) => s.text),
    duration
  );
}

function sanitize(segs: Segment[], duration: number): Segment[] {
  return segs.map((s, i) => {
    const start = Math.max(0, Math.min(s.start, duration));
    let end = Math.min(Math.max(s.end, start + 0.3), duration);
    if (i < segs.length - 1) end = Math.min(end, Math.max(start + 0.3, segs[i + 1].start));
    return { ...s, start, end };
  });
}

export interface TranscribeProgress {
  stage: "download" | "transcribing";
  device?: string;
  percent?: number;
  file?: string;
}

interface Chunk {
  timestamp: [number, number | null];
  text: string;
}

let worker: Worker | null = null;

export function transcribe(
  samples16k: Float32Array,
  duration: number,
  model: WhisperModel,
  language: string,
  onProgress: (p: TranscribeProgress) => void
): Promise<Segment[]> {
  if (!worker) worker = new Worker("/whisper-worker.js", { type: "module" });
  const w = worker;
  const files = new Map<string, { loaded: number; total: number }>();
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === "progress") {
        const d = msg.data;
        if (d.status === "progress" && d.file && d.total) {
          files.set(d.file, { loaded: d.loaded, total: d.total });
          let loaded = 0;
          let total = 0;
          files.forEach((f) => {
            loaded += f.loaded;
            total += f.total;
          });
          onProgress({ stage: "download", percent: total ? (loaded / total) * 100 : 0, file: d.file });
        }
      } else if (msg.type === "status") {
        onProgress({ stage: "transcribing", device: msg.device });
      } else if (msg.type === "result") {
        const chunks: Chunk[] = msg.data?.chunks || [];
        let segs: Segment[] = chunks
          .map((c) => ({
            start: c.timestamp[0] ?? 0,
            end: c.timestamp[1] ?? duration,
            text: (c.text || "").trim(),
          }))
          .filter((s) => s.text.length > 0);
        if (!segs.length && msg.data?.text) segs = [{ start: 0, end: duration, text: String(msg.data.text).trim() }];
        // keep timings sane and monotonic
        resolve(sanitize(segs, duration));
      } else if (msg.type === "error") {
        reject(new Error(msg.message));
      }
    };
    w.onerror = (e) => reject(new Error(e.message || "Transcription worker failed to start"));
    w.postMessage({ type: "transcribe", audio: samples16k, model, language }, [samples16k.buffer]);
  });
}

export function resetWorker() {
  worker?.terminate();
  worker = null;
}
