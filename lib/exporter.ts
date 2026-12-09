"use client";

import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
} from "mediabunny";
import { Renderer } from "./engine/render";
import type { RenderProject } from "./types";

export interface ExportOptions {
  width: number; // 1080 or 720
  fps: number;
  onProgress: (p: number, etaSec: number) => void;
  signal?: AbortSignal;
}

/** Cover / thumbnail PNG (1080×1920) — a strong frame with the hook text. */
export async function renderCover(project: RenderProject, title: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  const t = Math.min(project.contentEnd * 0.3, 6);
  const r = new Renderer({ ...project, hook: "", captions: false, progressBar: false, endCard: false });
  r.draw(ctx, Math.max(1.2, t));
  // title block
  const text = title.trim();
  if (text) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 520, 0, 1250);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.5, "rgba(0,0,0,0.6)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 520, 1080, 730);
    ctx.font = `800 92px ${project.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > 920) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    const shown = lines.slice(0, 4);
    const lh = 116;
    const top = 880 - ((shown.length - 1) * lh) / 2;
    shown.forEach((ln, i) => {
      ctx.lineWidth = 14;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.strokeText(ln, 540, top + i * lh);
      ctx.fillStyle = i === 0 ? "#f2c14e" : "#ffffff";
      ctx.fillText(ln, 540, top + i * lh);
    });
  }
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG failed"))), "image/png"));
}

/** Render every frame on a canvas and encode an MP4 fully in the browser (WebCodecs). */
export async function exportMp4(project: RenderProject, audio: AudioBuffer, opts: ExportOptions): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") {
    throw new Error(
      "Ye browser video encoding (WebCodecs) support nahi karta. Laptop/PC par Chrome ya Edge ka latest version use karein."
    );
  }
  const width = opts.width;
  const height = Math.round((width * 16) / 9);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas not available");

  const videoCodec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height });
  if (!videoCodec) throw new Error("Is device par koi bhi video codec encode nahi ho pa raha.");
  const audioCodec = await getFirstEncodableAudioCodec(["aac", "opus"], {
    numberOfChannels: Math.min(2, audio.numberOfChannels),
    sampleRate: audio.sampleRate,
  });
  if (!audioCodec) throw new Error("Is device par audio encode nahi ho pa raha.");

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  // Instagram-friendly bitrates: crisp, but a 2-minute reel stays ~100–130 MB at most.
  const videoBitrate = width >= 1080 ? 7_000_000 : 4_000_000;
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, bitrate: videoBitrate, keyFrameInterval: 2 });
  const audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: 192_000 });
  output.addVideoTrack(videoSource, { frameRate: opts.fps });
  output.addAudioTrack(audioSource);
  await output.start();

  try {
    await audioSource.add(audio);
    audioSource.close();

    const renderer = new Renderer(project);
    const frames = Math.ceil(project.duration * opts.fps);
    const startedAt = performance.now();
    for (let i = 0; i < frames; i++) {
      if (opts.signal?.aborted) throw new DOMException("Render cancelled", "AbortError");
      const t = i / opts.fps;
      renderer.draw(ctx, t);
      await videoSource.add(t, 1 / opts.fps);
      if (i % 10 === 0 || i === frames - 1) {
        const done = (i + 1) / frames;
        const elapsed = (performance.now() - startedAt) / 1000;
        opts.onProgress(done, done > 0.01 ? (elapsed / done) * (1 - done) : 0);
        // yield so the UI stays responsive
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    videoSource.close();
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  const buf = output.target.buffer;
  if (!buf) throw new Error("Encoding produced no data");
  return new Blob([buf], { type: "video/mp4" });
}
