import { AiPlan, CAMERAS, Camera, Gesture, GESTURES, Scene, SCENE_INFO, SCENE_KINDS, SceneKind, Segment } from "./types";

/**
 * AI Scene Director — free, no API key.
 * The app builds a prompt; the user pastes it into any free chatbot
 * (ChatGPT / Gemini / Claude) and pastes the JSON answer back here.
 */
export function buildDirectorPrompt(scenes: Scene[], segments: Segment[], username: string, imageCount = 0): string {
  const kinds = SCENE_KINDS.map((k) => `- ${k}: ${SCENE_INFO[k].meaning}`).join("\n");
  const shots = scenes
    .map((s, i) => `${i + 1}. [${s.start.toFixed(1)}s – ${s.end.toFixed(1)}s] ${s.text || "(no speech)"}`)
    .join("\n");
  const full = segments.map((s) => s.text.trim()).join(" ");
  return `You are the scene director for an animated spiritual storytelling reel (page: @${username || "osho.reframed"}).
The voice is a wise master's talk. The video is split into shots. For EACH shot pick the ONE visual that best matches the meaning of what is being said (not just a literal word match). Avoid using the same visual in neighbouring shots; use story characters (king, village, woman, child, thief) whenever the talk tells a story.

Available visuals (use only these ids):
${kinds}

Gestures for the master: ${GESTURES.join(", ")}
Camera moves: ${CAMERAS.join(", ")}

Full transcript:
"""${full}"""

Shots:
${shots}

Also write:
- "hook": a 3–8 word scroll-stopping line shown in the first 2 seconds, same language as the talk.
- captions for Instagram, a YouTube Shorts title (under 70 chars) + short description, and a Facebook caption, each in the same language/style as the talk (Hinglish is fine) with a call-to-follow @${username || "osho.reframed"}.
- 12–15 relevant hashtags (no # spam unrelated to the topic).
${imageCount ? `- "images": exactly ${imageCount} painting descriptions IN ENGLISH, one for each equal part of the talk in order (part 1 = first ${Math.round(100 / imageCount)}% of the talk, …). Each is a concrete visual scene (who, where, action, mood, light) that shows the MEANING of that part, e.g. "an old Indian sage under a banyan tree at dusk, disciples listening, oil lamps glowing". 15–30 words each, no text in the image.
` : ""}
Reply with ONLY valid JSON, no explanation, exactly in this shape:
{
  "hook": "...",
  "scenes": [ { "shot": 1, "kind": "wide", "gesture": "explain", "camera": "pushIn" } ],
  "captions": { "instagram": "...", "youtube_title": "...", "youtube_description": "...", "facebook": "..." },
  "hashtags": ["#osho", "..."]${imageCount ? `,
  "images": ["...", "..."]` : ""}
}
The "scenes" array must have exactly ${scenes.length} items, one per shot, in order.`;
}

export interface ParsedDirector {
  plan: AiPlan;
  scenes: Scene[];
  applied: number;
}

/** Tolerant JSON extraction: handles ```json fences and text around the object. */
function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("JSON nahi mila. AI ka poora jawab paste karo.");
  const body = cleaned
    .slice(first, last + 1)
    .replace(/[“”]/g, '"')
    .replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(body);
}

export function applyDirectorJson(text: string, scenes: Scene[]): ParsedDirector {
  const raw = extractJson(text) as Record<string, unknown>;
  const plan: AiPlan = {};
  if (typeof raw.hook === "string") plan.hook = raw.hook.trim().slice(0, 90);
  if (raw.captions && typeof raw.captions === "object") plan.captions = raw.captions as AiPlan["captions"];
  if (Array.isArray(raw.hashtags))
    plan.hashtags = raw.hashtags
      .filter((h): h is string => typeof h === "string")
      .map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, ""))
      .slice(0, 20);

  if (Array.isArray(raw.images))
    plan.images = raw.images.filter((h): h is string => typeof h === "string" && h.trim().length > 3).map((h) => h.trim().slice(0, 300));

  let applied = 0;
  const next = scenes.map((s) => ({ ...s }));
  if (Array.isArray(raw.scenes)) {
    raw.scenes.forEach((item: unknown, idx: number) => {
      if (!item || typeof item !== "object") return;
      const it = item as Record<string, unknown>;
      const shot = typeof it.shot === "number" ? it.shot - 1 : idx;
      const target = next[shot];
      if (!target) return;
      const kind = String(it.kind ?? "").trim().toLowerCase() as SceneKind;
      if ((SCENE_KINDS as readonly string[]).includes(kind)) {
        target.kind = kind;
        applied++;
      }
      const g = String(it.gesture ?? "").toLowerCase() as Gesture;
      if ((GESTURES as readonly string[]).includes(g)) target.gesture = g;
      const c = String(it.camera ?? "") as Camera;
      if ((CAMERAS as readonly string[]).includes(c)) target.camera = c;
    });
  }
  if (!applied && !plan.hook && !plan.captions) throw new Error("JSON me kaam ki cheez nahi mili (scenes / hook / captions).");
  return { plan, scenes: next, applied };
}

/** Offline fallback captions when no AI answer was pasted. */
export function fallbackCaptions(segments: Segment[], username: string) {
  const handle = `@${username || "osho.reframed"}`;
  const firstLine = segments[0]?.text.trim() ?? "";
  const tags = ["#osho", "#oshoquotes", "#oshoreframed", "#meditation", "#spirituality", "#wisdom", "#consciousness", "#innerpeace", "#awareness", "#reels", "#shorts", "#hindi", "#motivation", "#zen"];
  return {
    hook: firstLine.split(/\s+/).slice(0, 7).join(" "),
    captions: {
      instagram: `${firstLine}\n\nPoori baat suno, phir socho. 🙏\nFollow ${handle} for daily wisdom.`,
      youtube_title: `${firstLine.slice(0, 60)} | Osho Wisdom`,
      youtube_description: `${firstLine}\n\nSubscribe & follow ${handle} for daily wisdom.`,
      facebook: `${firstLine}\n\nShare karo agar dil ko chhua. Follow ${handle} 🙏`,
    },
    hashtags: tags,
  } satisfies AiPlan;
}

/** Ask an AI for the director JSON: our server (Gemini) first, then free Pollinations from the browser. */
export async function askDirector(prompt: string): Promise<{ text: string; provider: string }> {
  try {
    const r = await fetch("/api/director", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.text) return { text: j.text, provider: j.provider };
  } catch {}
  const r = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "openai",
      private: true,
      messages: [
        { role: "system", content: "You are a precise scene director. Reply with ONLY valid JSON, no markdown." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!r.ok) throw new Error(`Free AI busy hai (${r.status}). 1 minute baad try karo.`);
  const ct = r.headers.get("content-type") || "";
  const text = ct.includes("json") ? ((await r.json())?.choices?.[0]?.message?.content ?? "") : await r.text();
  if (!text) throw new Error("AI ne khali jawab diya.");
  return { text, provider: "Pollinations (open-source)" };
}
