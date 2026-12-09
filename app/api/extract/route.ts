import { EngineId, engineStatus, resolveReel } from "@/lib/server/extract";

/**
 * GET  → { engines: { instagram, cobalt, public } }  (which engines are configured)
 * POST { url, engine } → { mediaUrl, kind, engine }  then the browser streams it via /api/media
 */
export const maxDuration = 26;

export async function GET() {
  return Response.json({ engines: engineStatus() });
}

export async function POST(req: Request) {
  let url = "";
  let engine: EngineId | "auto" = "auto";
  try {
    const b = await req.json();
    url = String(b?.url || "").trim();
    if (["instagram", "cobalt", "public", "auto"].includes(b?.engine)) engine = b.engine;
  } catch {}
  try {
    return Response.json(await resolveReel(url, engine));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
