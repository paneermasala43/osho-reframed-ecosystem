import { listProfileReels, probeProfileEndpoints } from "@/lib/server/extract";

/**
 * GET /api/profile?username=x[&userId=..&cursor=..] → one page (~33 posts) of the account's reels.
 * The browser calls it repeatedly (one Instagram request per call) to stay inside serverless time limits.
 */
export const maxDuration = 26;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("probe") === "1") return Response.json(await probeProfileEndpoints(sp.get("username") || "instagram"));
  try {
    const page = await listProfileReels(sp.get("username") || "", sp.get("userId"), sp.get("cursor"));
    return Response.json(page);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
