/**
 * Auto AI Scene Director.
 * POST { prompt } → { text, provider }
 *
 * Provider order:
 *  1. Google Gemini — only if GEMINI_API_KEY is set in Netlify env vars (free tier key
 *     from aistudio.google.com). Optional GEMINI_MODEL (default gemini-2.5-flash).
 *  2. Pollinations.ai — free, open-source models, no key needed.
 * The key never reaches the browser.
 */
export const maxDuration = 26;

const SYSTEM = "You are a precise scene director. Reply with ONLY valid JSON, no markdown, no explanation.";

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ac = new AbortController();
  const id = setTimeout(() => ac.abort(), ms);
  try {
    return await p(ac.signal);
  } finally {
    clearTimeout(id);
  }
}

async function gemini(prompt: string, key: string): Promise<string> {
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const r = await withTimeout(
    (signal) =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
        }),
      }),
    22_000
  );
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const j = await r.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("Gemini empty");
  return text;
}

async function pollinations(prompt: string): Promise<string> {
  const r = await withTimeout(
    (signal) =>
      fetch("https://text.pollinations.ai/openai", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai",
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: prompt },
          ],
          private: true,
        }),
      }),
    55_000
  );
  if (!r.ok) throw new Error(`Pollinations ${r.status}`);
  const ct = r.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const j = await r.json();
    const text = j?.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("Pollinations empty");
    return text;
  }
  return r.text();
}

export async function POST(req: Request) {
  let prompt = "";
  try {
    const body = await req.json();
    prompt = typeof body?.prompt === "string" ? body.prompt : "";
  } catch {}
  if (!prompt || prompt.length > 60_000) return Response.json({ error: "Invalid prompt" }, { status: 400 });

  // Only Gemini runs on the server (fast). Without a key the browser calls the free
  // Pollinations endpoint directly, which avoids serverless time limits.
  // Set DIRECTOR_SERVER_POLLINATIONS=1 to also try Pollinations here.
  const key = process.env.GEMINI_API_KEY;
  const errors: string[] = [];
  if (key) {
    try {
      return Response.json({ text: await gemini(prompt, key), provider: "Google Gemini" });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (process.env.DIRECTOR_SERVER_POLLINATIONS === "1") {
    try {
      return Response.json({ text: await pollinations(prompt), provider: "Pollinations (open-source)" });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return Response.json({ error: errors.join(", ") || "no server AI configured", fallback: true }, { status: 503 });
}
