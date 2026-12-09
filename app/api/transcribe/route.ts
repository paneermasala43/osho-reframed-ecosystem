/**
 * Cloud transcription via Groq (OpenAI-compatible Whisper API, free tier).
 * Enabled only when GROQ_API_KEY is set in Netlify env vars (console.groq.com).
 * GET  → { cloud: boolean }
 * POST multipart { file: small mp3, language } → { segments: [{start,end,text}] }
 * The key never reaches the browser.
 */
export const maxDuration = 26;

const LANG: Record<string, string> = { hindi: "hi", english: "en", urdu: "ur", punjabi: "pa" };

export async function GET() {
  return Response.json({ cloud: !!process.env.GROQ_API_KEY });
}

export async function POST(req: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return Response.json({ error: "Cloud transcription set nahi hai (GROQ_API_KEY missing)." }, { status: 400 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Invalid upload" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: "Audio missing" }, { status: 400 });
  if (file.size > 5.5 * 1024 * 1024) return Response.json({ error: "Audio bahut lambi hai cloud ke liye (max ~15 min)." }, { status: 413 });

  const out = new FormData();
  out.append("file", file, "audio.mp3");
  out.append("model", process.env.GROQ_MODEL || "whisper-large-v3");
  out.append("response_format", "verbose_json");
  out.append("temperature", "0");
  const lang = LANG[String(form.get("language") || "")];
  if (lang) out.append("language", lang);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 24_000);
  try {
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: out,
      signal: ac.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Groq error ${r.status}`;
      return Response.json({ error: msg }, { status: 502 });
    }
    const segments = (j.segments || []).map((s: { start: number; end: number; text: string }) => ({
      start: Number(s.start) || 0,
      end: Number(s.end) || 0,
      text: String(s.text || ""),
    }));
    if (!segments.length && j.text) segments.push({ start: 0, end: Number(j.duration) || 0, text: String(j.text) });
    return Response.json({ segments });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
