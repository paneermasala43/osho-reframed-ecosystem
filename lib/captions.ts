import { askDirector } from "./director";
import type { PlatformId, Segment } from "./types";

/**
 * Platform-ready posts written from THIS video's transcript: caption + 5 hashtags in one text,
 * inside each platform's limit.
 *   YouTube Shorts: title max 100 characters (hashtags included) — the title is the caption.
 *   Instagram: caption max 2,200 characters; Instagram recommends 3–5 hashtags.
 *   Facebook: very long allowed, short captions perform best on Reels (we keep ≤ 600).
 */
export const POST_LIMITS: Record<PlatformId, number> = { youtube: 100, instagram: 2200, facebook: 600 };

export type Posts = Record<PlatformId, string>;

/** Length the way YouTube counts it (Unicode code points). */
export const charCount = (s: string) => [...s].length;

function cleanTag(t: string) {
  const w = t.replace(/^#+/, "").replace(/[^\p{L}\p{M}\p{N}_]/gu, "");
  return w ? `#${w}` : "";
}

function uniqTags(tags: string[]) {
  const out: string[] = [];
  for (const t of tags.map(cleanTag)) if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  return out;
}

function clip(s: string, max: number) {
  const cp = [...s.trim()];
  if (cp.length <= max) return s.trim();
  const cut = cp.slice(0, Math.max(0, max - 1)).join("");
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, "") + "…";
}

/** Caption + hashtags in one block, always within the platform limit. */
export function composePost(platform: PlatformId, text: string, tags: string[]): string {
  const t = uniqTags(tags).slice(0, 5);
  if (platform === "youtube") {
    // keep all 5 tags if the title can still say something (≥ 30 chars), else drop the longest tags
    let use = [...t];
    const room = () => POST_LIMITS.youtube - charCount(use.join(" ")) - 1;
    while (use.length > 3 && room() < 30) use = use.filter((x) => x !== use.reduce((a, b) => (charCount(b) > charCount(a) ? b : a)));
    const title = clip(text.replace(/\s*\n+\s*/g, " "), room());
    return `${title} ${use.join(" ")}`.trim();
  }
  const tagLine = t.join(" ");
  const body = clip(text, POST_LIMITS[platform] - charCount(tagLine) - 2);
  return `${body}\n\n${tagLine}`.trim();
}

export function buildCaptionPrompt(segments: Segment[], hook: string, username: string): string {
  const full = segments.map((s) => s.text.trim()).join(" ").slice(0, 6000);
  const handle = `@${username || "osho.reframed"}`;
  return `You write social media posts for ONE specific short video. Base everything on what is actually said in it — no generic filler, no claims that are not in the video.

Video transcript:
"""${full}"""
${hook ? `On-screen hook: "${hook}"` : ""}

Write in the SAME language and script as the transcript (if it is Hindi, write natural Hindi/Hinglish the way Indian creators write).
Return ONLY valid JSON:
{
  "youtube": "Shorts title, max 40 characters, the core idea of THIS video, no hashtags, no emoji spam",
  "instagram": "2–4 short lines: the key insight from the video, one reflective question or takeaway, then 'Follow ${handle} for daily wisdom'. Max 400 characters. No hashtags.",
  "facebook": "1–3 short lines in a warm conversational tone about this video's message, end with a question to invite comments. Max 300 characters. No hashtags.",
  "hashtags": ["exactly 5 hashtags specific to THIS video's topic, each under 14 characters, mix of the topic + 1 broad one like #osho"]
}`;
}

function extract(text: string): Record<string, unknown> {
  const c = text.replace(/```(?:json)?/gi, "");
  const a = c.indexOf("{");
  const b = c.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no json");
  return JSON.parse(c.slice(a, b + 1).replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, "$1"));
}

/** Ask the AI for video-specific posts; falls back to the director captions when the AI is unavailable. */
export async function generatePosts(
  segments: Segment[],
  hook: string,
  username: string,
  fallback: { instagram: string; youtube: string; facebook: string; hashtags: string[] }
): Promise<{ posts: Posts; fromAi: boolean }> {
  try {
    if (!segments.length) throw new Error("no transcript");
    const { text } = await askDirector(buildCaptionPrompt(segments, hook, username));
    const j = extract(text);
    const tags = Array.isArray(j.hashtags) ? (j.hashtags as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const allTags = uniqTags([...tags, ...fallback.hashtags]);
    const str = (k: string, fb: string) => (typeof j[k] === "string" && (j[k] as string).trim() ? (j[k] as string) : fb);
    return {
      fromAi: true,
      posts: {
        youtube: composePost("youtube", str("youtube", fallback.youtube), allTags),
        instagram: composePost("instagram", str("instagram", fallback.instagram), allTags),
        facebook: composePost("facebook", str("facebook", fallback.facebook), allTags),
      },
    };
  } catch {
    return {
      fromAi: false,
      posts: {
        youtube: composePost("youtube", fallback.youtube, fallback.hashtags),
        instagram: composePost("instagram", fallback.instagram, fallback.hashtags),
        facebook: composePost("facebook", fallback.facebook, fallback.hashtags),
      },
    };
  }
}
