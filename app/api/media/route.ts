import { PROXY_HEADERS, proxyAllowed } from "@/lib/server/extract";

/**
 * Streams the reel's audio (or video, as fallback) from Instagram's CDN to the browser,
 * which has no CORS access to it. The browser keeps it in memory, converts to MP3 and
 * only the MP3 is stored — nothing is written to the user's Downloads.
 */
export const maxDuration = 26;

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("u");
  let target: URL;
  try {
    target = new URL(raw || "");
  } catch {
    return new Response("Bad url", { status: 400 });
  }
  if (!proxyAllowed(target)) return new Response("Host not allowed", { status: 403 });
  const upstream = await fetch(target.toString(), { headers: PROXY_HEADERS, redirect: "follow", cache: "no-store" });
  if (!upstream.ok || !upstream.body) return new Response(`Upstream error ${upstream.status}`, { status: 502 });
  const headers: Record<string, string> = {
    "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
    "Cache-Control": "no-store",
  };
  const len = upstream.headers.get("content-length");
  if (len) headers["Content-Length"] = len;
  return new Response(upstream.body, { status: 200, headers });
}
