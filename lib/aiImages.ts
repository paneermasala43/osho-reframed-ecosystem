"use client";

import { SCENE_INFO, type Scene } from "./types";

/**
 * AI painting scenes. Free, open-source FLUX model through Pollinations (no key).
 * The free tier allows about 1 image every 45 s per visitor, so a video gets a few
 * paintings (one per ~10 s of talk), each shown with a slow Ken Burns zoom/pan.
 */
export interface ImageSlot {
  start: number;
  end: number;
  prompt: string;
  img: ImageBitmap | null;
}

export const STYLE =
  "oil painting, Indian spiritual art, cinematic warm golden light, rich brush texture, soft glow, masterpiece, highly detailed, vertical composition, no text, no letters, no watermark";

export function imageCount(contentEnd: number) {
  return Math.max(3, Math.min(7, Math.round(contentEnd / 10)));
}

/** Split the talk into N equal time slots; give each a prompt (AI-written if we have it). */
export function planSlots(scenes: Scene[], contentEnd: number, aiPrompts: string[] = []): ImageSlot[] {
  const n = imageCount(contentEnd);
  const len = contentEnd / n;
  const slots: ImageSlot[] = [];
  for (let i = 0; i < n; i++) {
    const start = i * len;
    const end = i === n - 1 ? Number.POSITIVE_INFINITY : (i + 1) * len;
    const inSlot = scenes.filter((s) => s.start < (i + 1) * len && s.end > start);
    const kind = inSlot[0]?.kind ?? "wide";
    const said = inSlot.map((s) => s.text).join(" ").slice(0, 160);
    const fallback = `${SCENE_INFO[kind].meaning.split(";")[0]}${said ? `, illustrating: ${said}` : ""}`;
    slots.push({ start, end, prompt: (aiPrompts[i] || fallback).trim(), img: null });
  }
  return slots;
}

const wait = (ms: number, signal?: () => boolean) =>
  new Promise<void>((res) => {
    const t0 = Date.now();
    const tick = () => (Date.now() - t0 >= ms || (signal && !signal()) ? res() : setTimeout(tick, 500));
    tick();
  });

async function fetchOne(prompt: string, seed: number, alive: () => boolean, onWait: (s: number) => void): Promise<ImageBitmap | null> {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(`${prompt}, ${STYLE}`)}?width=768&height=1344&nologo=true&model=flux&seed=${seed}`;
  for (let attempt = 0; attempt < 6 && alive(); attempt++) {
    try {
      const r = await fetch(url, { mode: "cors" });
      if (r.ok && (r.headers.get("content-type") || "").startsWith("image/")) {
        return await createImageBitmap(await r.blob());
      }
      // free tier: "Retry after 27s"
      let secs = Number(r.headers.get("retry-after")) || 0;
      if (!secs) {
        const body = await r.text().catch(() => "");
        secs = Number(body.match(/retry after (\d+)/i)?.[1]) || 46;
      }
      onWait(secs);
      await wait((secs + 1) * 1000, alive);
    } catch {
      onWait(10);
      await wait(10_000, alive);
    }
  }
  return null;
}

/** Generate all slot images one by one. Failed ones stay null (the drawn scene is used there). */
export async function generateSlotImages(
  slots: ImageSlot[],
  alive: () => boolean,
  onProgress: (label: string) => void
): Promise<ImageSlot[]> {
  const out = slots.map((s) => ({ ...s }));
  const base = Math.floor(Math.random() * 100000);
  for (let i = 0; i < out.length && alive(); i++) {
    onProgress(`AI painting ${i + 1}/${out.length} ban rahi hai…`);
    out[i].img = await fetchOne(out[i].prompt, base + i, alive, (s) =>
      onProgress(`AI painting ${i + 1}/${out.length} · free server ki line mein (${s}s)…`)
    );
  }
  return out;
}
