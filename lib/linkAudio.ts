"use client";

import { decodeToAudioBuffer, encodeMp3, formatTime } from "./audio";
import { saveMedia } from "./mediaStore";
import { useStudio } from "./store";

export type LinkEngine = "auto" | "instagram" | "cobalt" | "public";
type Progress = (label: string, pct: number) => void;

/** Reel link → our server finds the audio → streamed into memory (never saved as MP4). */
export async function fetchReelAudio(url: string, engine: LinkEngine, onProgress: Progress = () => {}): Promise<Blob> {
  onProgress("Reel dhoond rahe hain…", 8);
  const r = await fetch("/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, engine }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.mediaUrl) throw new Error(j.error || `Server error ${r.status}`);

  onProgress(j.kind === "audio" ? "Sirf audio aa raha hai…" : "Audio stream aa raha hai…", 20);
  const media = await fetch(`/api/media?u=${encodeURIComponent(j.mediaUrl)}`);
  if (!media.ok || !media.body) throw new Error(`Media nahi aaya (${media.status}). Dobara try karo.`);
  const total = Number(media.headers.get("content-length")) || 0;
  const reader = media.body.getReader();
  const parts: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress(`Audio aa raha hai… ${(got / 1048576).toFixed(1)} MB`, 20 + (total ? (got / total) * 40 : 20));
  }
  return new Blob(parts, { type: media.headers.get("content-type") || "application/octet-stream" });
}

function baseName(name: string) {
  return (
    name
      .replace(/\.[^.]+$/, "")
      .replace(/[^\p{L}\p{N}\-_ ]+/gu, "")
      .trim()
      .slice(0, 50) || "audio"
  ).replace(/\s+/g, "-");
}

/** Any audio/video blob → (256 kbps MP3) → Media Tray → loaded as the current audio. */
export async function ingestAudio(src: Blob, srcName: string, isMp3: boolean, onProgress: Progress = () => {}) {
  onProgress("Audio decode ho raha hai…", 62);
  const buf = await decodeToAudioBuffer(src);
  let blob: Blob = src;
  let name = srcName;
  if (!isMp3) {
    blob = await encodeMp3(buf, 256, (p) => onProgress("MP3 (256 kbps) ban raha hai…", 65 + p * 25));
    name = `${baseName(srcName)}.mp3`;
  }
  onProgress("Media Tray mein save ho raha hai…", 92);
  const { item, stored } = await saveMedia(blob, name, "audio", buf.duration);
  const st = useStudio.getState();
  await st.refreshMedia();
  await st.loadAudio(item);
  return {
    stored,
    message: stored
      ? `Audio ready (${formatTime(buf.duration)}) — Media Tray mein save ho gaya.`
      : `Browser storage full thi, file download kar di gayi. Audio phir bhi load hai (${formatTime(buf.duration)}).`,
  };
}
