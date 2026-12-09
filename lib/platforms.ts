import type { PlatformId, Scene, Segment } from "./types";

export const PLATFORMS: { id: PlatformId; label: string; note: string }[] = [
  { id: "instagram", label: "Instagram Reel", note: "Full audio length" },
  { id: "youtube", label: "YouTube Shorts", note: "Shorts 3 min tak — poori audio" },
  { id: "facebook", label: "Facebook Reel", note: "Reels 90 sec tak — usse lambi baat poori line par khatam" },
];

export const DEFAULT_LIMITS: Record<PlatformId, number | null> = {
  instagram: null,
  youtube: 175, // Shorts allow up to 3 min (incl. the 2.5 s follow card)
  facebook: 87, // Reels up to 90 s (incl. the follow card)
};

export const END_CARD_SECONDS = 2.5;
export const PLAIN_TAIL_SECONDS = 0.8;

const SENTENCE_END = /[.!?।|]["')\]]?$/;

/**
 * Where to stop the spoken content so the video never ends mid-thought.
 * Preference: end of a full sentence → end of any transcript chunk → a quiet
 * pause in the audio → the target itself (last resort).
 */
export function findCutPoint(
  segments: Segment[],
  envelope: Float32Array,
  envFps: number,
  audioDuration: number,
  target: number | null
): number {
  if (target == null || target >= audioDuration - 0.3) return trimTrailingSilence(envelope, envFps, audioDuration);
  const lo = target * 0.6;
  const inRange = (t: number) => t >= lo && t <= target;
  const sentenceEnds = segments.filter((s) => SENTENCE_END.test(s.text.trim()) && inRange(s.end)).map((s) => s.end);
  if (sentenceEnds.length) return Math.max(...sentenceEnds);
  const chunkEnds = segments.filter((s) => inRange(s.end)).map((s) => s.end);
  if (chunkEnds.length) return Math.max(...chunkEnds);
  // quietest moment in the last 25% of the window
  const from = Math.floor(target * 0.75 * envFps);
  const to = Math.min(envelope.length - 1, Math.floor(target * envFps));
  let best = to;
  let bestV = Infinity;
  for (let i = from; i <= to; i++) {
    let v = 0;
    for (let k = -3; k <= 3; k++) v += envelope[Math.min(envelope.length - 1, Math.max(0, i + k))];
    if (v < bestV) {
      bestV = v;
      best = i;
    }
  }
  return best / envFps;
}

function trimTrailingSilence(envelope: Float32Array, envFps: number, duration: number) {
  let i = envelope.length - 1;
  // only real silence is trimmed, so soft last words are never cut
  while (i > 0 && envelope[i] < 0.008) i--;
  return Math.min(duration, Math.max(1, (i + 6) / envFps));
}

/** Cut the scene list to a platform length and stretch the last scene over the tail. */
export function scenesForLength(scenes: Scene[], contentEnd: number, total: number): Scene[] {
  const kept = scenes.filter((s) => s.start < contentEnd - 0.5).map((s) => ({ ...s }));
  if (!kept.length && scenes.length) kept.push({ ...scenes[0], start: 0 });
  if (kept.length) kept[kept.length - 1].end = total;
  return kept;
}
