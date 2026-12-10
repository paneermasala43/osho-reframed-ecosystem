/**
 * Server-side Instagram reel → audio URL resolver (used by /api/extract).
 *
 * Since 2025 Instagram returns 401 for anonymous requests, so the reliable engine
 * needs a logged-in session of a (spare) account, configured ONLY as Vercel env vars:
 *   IG_SESSIONID   (required)  value of the "sessionid" cookie
 *   IG_DS_USER_ID  (optional)  value of the "ds_user_id" cookie
 *   IG_CSRFTOKEN   (optional)  value of the "csrftoken" cookie
 * Optional second engine: a self-hosted Cobalt instance (COBALT_API_URL, COBALT_API_KEY).
 */

export type EngineId = "instagram" | "cobalt" | "public";

export interface Resolved {
  mediaUrl: string;
  kind: "audio" | "video";
  engine: EngineId;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IG_APP_ID = "936619743392459";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const REEL_RE = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})/i;

export function engineStatus(): Record<EngineId | "graph", boolean> {
  return {
    graph: !!(process.env.META_ACCESS_TOKEN && process.env.META_IG_USER_ID),
    instagram: !!process.env.IG_SESSIONID,
    cobalt: !!process.env.COBALT_API_URL,
    public: true,
  };
}

function shortcodeToId(code: string): string {
  let id = BigInt(0);
  for (const ch of code.slice(0, 11)) id = id * BigInt(64) + BigInt(ALPHABET.indexOf(ch));
  return id.toString();
}

async function timed(url: string, init: RequestInit = {}, ms = 9000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ac.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

function decodeEntities(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/** Audio-only track from the DASH manifest (small, exactly the reel's sound). */
function audioFromDash(manifest: string | undefined): string | null {
  if (!manifest) return null;
  const sets = manifest.split(/<AdaptationSet/i).slice(1);
  for (const set of sets) {
    const head = set.slice(0, 400);
    if (!/contentType="audio"|mimeType="audio/i.test(head)) continue;
    const m = set.match(/<BaseURL>([^<]+)<\/BaseURL>/i);
    if (m) return decodeEntities(m[1].trim());
  }
  return null;
}

interface IgItem {
  video_dash_manifest?: string;
  video_versions?: { url: string; width?: number; height?: number }[];
  carousel_media?: IgItem[];
}

function pickFromItem(item: IgItem | undefined): { url: string; kind: "audio" | "video" } | null {
  if (!item) return null;
  const media = item.video_versions?.length ? item : item.carousel_media?.find((c) => c.video_versions?.length);
  if (!media) return null;
  const a = audioFromDash(media.video_dash_manifest);
  if (a) return { url: a, kind: "audio" };
  const v = [...(media.video_versions ?? [])].sort((x, y) => (x.width ?? 0) - (y.width ?? 0))[0];
  return v ? { url: v.url, kind: "video" } : null;
}

/** Env cookie values pasted from DevTools often carry spaces/newlines/quotes → invalid header. */
function envCookie(name: string): string {
  let v = (process.env[name] || "").replace(/[\s"';]/g, "");
  if (v.toLowerCase().startsWith("sessionid=")) v = v.slice(10);
  return v;
}

/** Headers for logged-in Instagram web API calls, or null when no session is configured. */
function sessionHeaders(referer: string): Record<string, string> | null {
  const sid = envCookie("IG_SESSIONID");
  if (!sid) return null;
  const ds = envCookie("IG_DS_USER_ID") || (decodeURIComponent(sid).match(/^(\d+):/)?.[1] ?? "");
  const csrf = envCookie("IG_CSRFTOKEN");
  const cookie = [`sessionid=${sid}`, ds ? `ds_user_id=${ds}` : "", csrf ? `csrftoken=${csrf}` : ""].filter(Boolean).join("; ");
  const headers: Record<string, string> = {
    "User-Agent": UA,
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "X-IG-App-ID": IG_APP_ID,
    "X-Requested-With": "XMLHttpRequest",
    Referer: referer || "https://www.instagram.com/",
    Origin: "https://www.instagram.com",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
    "X-ASBD-ID": "129477",
    "X-IG-WWW-Claim": "0",
    Cookie: cookie,
  };
  if (csrf) headers["X-CSRFToken"] = csrf;
  return headers;
}

async function igJson(url: string, referer: string, notFound = "Ye username nahi mila.") {
  const headers = sessionHeaders(referer);
  if (!headers) throw new Error("Vercel (Settings → Environment Variables) mein IG_SESSIONID set nahi hai.");
  const r = await timed(url, { headers });
  if (r.status === 401 || r.status === 403) throw new Error("Instagram session expire ho gaya (IG_SESSIONID naya daalo).");
  if (r.status === 429) throw new Error("Instagram ne thodi der ke liye rok diya (bahut requests). 10–15 min baad try karo.");
  if (r.status === 404) throw new Error(notFound);
  if (!r.ok) throw new Error(`Instagram ${r.status}`);
  const text = await r.text();
  // A logged-out / expired session gets Instagram's HTML login page with status 200
  if (/^\s*</.test(text) || r.url.includes("/accounts/login")) {
    // non-secret diagnostics: where Instagram sent us, and whether the cookie looks like a session id
    const sid = decodeURIComponent(envCookie("IG_SESSIONID"));
    const fmt = /^\d+:[A-Za-z0-9]+:\d+/.test(sid) ? "format ok" : `format galat (${sid.length} chars)`;
    let where = "?";
    try { where = new URL(r.url).pathname; } catch {}
    const challenge = where.includes("challenge") || /challenge/i.test(text.slice(0, 4000));
    throw new Error(
      (challenge
        ? "Instagram 'challenge' maang raha hai — spare account ko app mein kholo, jo verify/‘This was me’ aaye use approve karo, phir naya IG_SESSIONID daalo."
        : "Instagram session expire/logout ho gaya — spare account se dobara login karke naya IG_SESSIONID Vercel (Settings → Environment Variables) mein daalo, phir Redeploy.") +
        ` [IG ${r.status} → ${where}; session ${fmt}]`
    );
  }
  return JSON.parse(text);
}

export interface ProfileReel {
  code: string;
  taken: number; // unix seconds
  caption: string;
  duration: number;
  views: number;
}

/**
 * Official route: Instagram Graph API "Business Discovery". Lists the public media of any
 * Business/Creator account by username. Needs (Vercel env, set by the owner):
 *   META_ACCESS_TOKEN  long-lived token with instagram_basic + pages_show_list (+ business_management)
 *   META_IG_USER_ID    the owner's own Instagram professional account id
 */
export function hasGraphApi() {
  return !!(process.env.META_ACCESS_TOKEN && process.env.META_IG_USER_ID);
}

async function listViaGraph(name: string, cursor: string | null) {
  const token = (process.env.META_ACCESS_TOKEN || "").trim();
  const me = (process.env.META_IG_USER_ID || "").trim();
  const mediaFields = "id,permalink,media_type,media_product_type,timestamp,caption,like_count";
  const media = `media.limit(50)${cursor ? `.after(${cursor})` : ""}{${mediaFields}}`;
  const fields = `business_discovery.username(${name}){id,username,name,media_count,${media}}`;
  const url = `https://graph.facebook.com/${encodeURIComponent(me)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
  const r = await timed(url, {}, 15000);
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.error) {
    const m: string = j?.error?.message || `Meta API ${r.status}`;
    if (/does not exist|cannot be loaded|Invalid user id/i.test(m)) throw new Error("Ye username nahi mila, ya ye business/creator account nahi hai.");
    if (/token|session has expired|OAuth/i.test(m)) throw new Error("Meta token expire/galat hai (META_ACCESS_TOKEN naya banao).");
    if (/limit/i.test(m)) throw new Error("Meta API ki ghante ki limit poori ho gayi. 1 ghante baad try karo.");
    throw new Error(m);
  }
  const bd = j.business_discovery;
  type GMedia = { permalink?: string; media_type?: string; media_product_type?: string; timestamp?: string; caption?: string; like_count?: number };
  const reels: ProfileReel[] = ((bd?.media?.data ?? []) as GMedia[])
    .filter((m) => m.media_type === "VIDEO" || m.media_product_type === "REELS")
    .map((m) => ({
      code: m.permalink?.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? "",
      taken: m.timestamp ? Math.floor(Date.parse(m.timestamp) / 1000) : 0,
      caption: (m.caption ?? "").slice(0, 160),
      duration: 0,
      views: m.like_count ?? 0,
    }))
    .filter((m) => m.code);
  const after = bd?.media?.paging?.cursors?.after;
  const hasNext = !!bd?.media?.paging?.next;
  return { userId: String(bd?.id ?? ""), fullName: bd?.name || "", reels, next: hasNext && after ? String(after) : null };
}

/** One page of a user's video posts (reels). Pass `cursor` from the previous page. */
export async function listProfileReels(
  username: string,
  userId: string | null,
  cursor: string | null
): Promise<{ userId: string; fullName: string; reels: ProfileReel[]; next: string | null }> {
  const name = username.replace(/^@/, "").trim().toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(name)) throw new Error("Username sahi nahi hai.");
  if (hasGraphApi()) return listViaGraph(name, cursor);
  const referer = `https://www.instagram.com/${name}/`;
  let fullName = "";
  const q = new URLSearchParams({ count: "33" });
  if (cursor) q.set("max_id", cursor);
  // First page: the username feed endpoint returns the posts AND the user (one request).
  // Later pages: by numeric id. web_profile_info is only a fallback (Instagram rate-limits it hard).
  let j;
  let id = userId;
  if (!id) {
    try {
      j = await igJson(`https://www.instagram.com/api/v1/feed/user/${name}/username/?${q}`, referer);
      id = j?.user?.pk_id || j?.user?.pk ? String(j.user.pk_id || j.user.pk) : null;
      fullName = j?.user?.full_name || "";
    } catch (e) {
      if (e instanceof Error && /session|rok diya/.test(e.message)) throw e;
    }
    if (!id) {
      const p = await igJson(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${name}`, referer);
      const u = p?.data?.user;
      if (!u?.id) throw new Error("Ye username nahi mila.");
      if (u.is_private && !u.followed_by_viewer) throw new Error("Ye account private hai.");
      id = String(u.id);
      fullName = u.full_name || "";
      j = null;
    }
  }
  if (!j) j = await igJson(`https://www.instagram.com/api/v1/feed/user/${id}/?${q}`, referer);
  type FeedItem = {
    code?: string;
    taken_at?: number;
    media_type?: number;
    video_duration?: number;
    play_count?: number;
    view_count?: number;
    caption?: { text?: string } | null;
  };
  const reels: ProfileReel[] = ((j?.items ?? []) as FeedItem[])
    .filter((it) => it.media_type === 2 && it.code)
    .map((it) => ({
      code: it.code!,
      taken: it.taken_at ?? 0,
      caption: (it.caption?.text ?? "").slice(0, 160),
      duration: Math.round(it.video_duration ?? 0),
      views: it.play_count ?? it.view_count ?? 0,
    }));
  return { userId: id!, fullName, reels, next: j?.more_available && j?.next_max_id ? String(j.next_max_id) : null };
}

/** Find a playable URL inside any Instagram JSON/HTML blob. */
function scanForMedia(text: string): Resolved | null {
  const unesc = (x: string) => {
    try {
      return JSON.parse(`"${x}"`) as string;
    } catch {
      return x.replace(/\\\//g, "/");
    }
  };
  const vv = text.match(/"video_versions":\s*\[\s*\{[^\]]*?"url":"((?:[^"\\]|\\.)+)"/);
  if (vv) return { mediaUrl: unesc(vv[1]), kind: "video", engine: "instagram" };
  const vu = text.match(/"video_url":"((?:[^"\\]|\\.)+)"/);
  if (vu) return { mediaUrl: unesc(vu[1]), kind: "video", engine: "instagram" };
  return null;
}

async function viaSession(code: string): Promise<Resolved | null> {
  const referer = `https://www.instagram.com/reel/${code}/`;
  const headers = sessionHeaders(referer);
  if (!headers) return null;
  const notes: string[] = [];

  // 1. web API media info
  try {
    const j = await igJson(`https://www.instagram.com/api/v1/media/${shortcodeToId(code)}/info/`, referer,
      "Instagram ne ye reel nahi di (reel private/deleted ho sakti hai)."
    );
    const pick = pickFromItem(j?.items?.[0]);
    if (pick) return { mediaUrl: pick.url, kind: pick.kind, engine: "instagram" };
    notes.push("api: no media");
  } catch (e) {
    notes.push(`api: ${e instanceof Error ? e.message : String(e)}`);
  }

  // 2. GraphQL post query with the session
  try {
    const variables = JSON.stringify({ shortcode: code, fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null });
    const r = await timed("https://www.instagram.com/graphql/query", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
      body: `doc_id=8845758582119845&variables=${encodeURIComponent(variables)}`,
    });
    const t = await r.text();
    const hit = scanForMedia(t);
    if (hit) return hit;
    notes.push(`graphql: ${r.status}${/^\s*</.test(t) ? " html" : ""}`);
  } catch (e) {
    notes.push(`graphql: ${e instanceof Error ? e.message : String(e)}`);
  }

  // 3. the reel page itself (logged-in HTML embeds the media JSON)
  try {
    const { "X-Requested-With": _x, "Sec-Fetch-Mode": _m, "Sec-Fetch-Dest": _d, ...pageHeaders } = headers;
    void _x; void _m; void _d;
    const r = await timed(referer, { headers: { ...pageHeaders, Accept: "text/html,application/xhtml+xml", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" } });
    const t = await r.text();
    const hit = scanForMedia(t);
    if (hit) return hit;
    let where = "?";
    try { where = new URL(r.url).pathname; } catch {}
    notes.push(`page: ${r.status} → ${where}`);
  } catch (e) {
    notes.push(`page: ${e instanceof Error ? e.message : String(e)}`);
  }

  // 4. embed page with the session cookie
  try {
    const r = await timed(`https://www.instagram.com/p/${code}/embed/captioned/`, { headers: { "User-Agent": UA, Cookie: headers.Cookie } });
    const t = await r.text();
    const hit = scanForMedia(t);
    if (hit) return hit;
    notes.push(`embed: ${r.status}`);
  } catch (e) {
    notes.push(`embed: ${e instanceof Error ? e.message : String(e)}`);
  }

  throw new Error(notes.join(" | "));
}

async function viaCobalt(url: string): Promise<Resolved | null> {
  const api = process.env.COBALT_API_URL;
  if (!api) return null;
  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  if (process.env.COBALT_API_KEY) headers.Authorization = `Api-Key ${process.env.COBALT_API_KEY}`;
  const r = await timed(api, {
    method: "POST",
    headers,
    body: JSON.stringify({ url, downloadMode: "audio", audioFormat: "mp3", audioBitrate: "320" }),
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  if ((j?.status === "tunnel" || j?.status === "redirect") && j.url) return { mediaUrl: j.url, kind: "audio", engine: "cobalt" };
  if (j?.status === "picker" && j.audio) return { mediaUrl: j.audio, kind: "audio", engine: "cobalt" };
  return null;
}

/** Anonymous attempts — Instagram usually blocks these now, kept as a free last try. */
async function viaPublic(code: string): Promise<Resolved | null> {
  const variables = JSON.stringify({ shortcode: code, fetch_tagged_user_count: null, hoisted_comment_id: null, hoisted_reply_id: null });
  try {
    const r = await timed(
      `https://www.instagram.com/graphql/query/?doc_id=8845758582119845&variables=${encodeURIComponent(variables)}`,
      { headers: { "User-Agent": UA, "X-IG-App-ID": IG_APP_ID, "X-Requested-With": "XMLHttpRequest", Referer: `https://www.instagram.com/reel/${code}/` } }
    );
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const m = j?.data?.xdt_shortcode_media || j?.data?.shortcode_media;
      if (m?.video_url) return { mediaUrl: m.video_url, kind: "video", engine: "public" };
    }
  } catch {}
  try {
    const r = await timed(`https://www.instagram.com/p/${code}/embed/captioned/`, { headers: { "User-Agent": UA } });
    if (r.ok) {
      const html = await r.text();
      const m = html.match(/"video_url":"((?:[^"\\]|\\.)+)"/);
      if (m) return { mediaUrl: JSON.parse(`"${m[1]}"`), kind: "video", engine: "public" };
    }
  } catch {}
  return null;
}

export async function resolveReel(rawUrl: string, engine: EngineId | "auto"): Promise<Resolved> {
  const m = rawUrl.match(REEL_RE);
  if (!m) throw new Error("Ye Instagram reel ka sahi link nahi lag raha. Example: https://www.instagram.com/reel/XXXX/");
  const code = m[1];
  const clean = `https://www.instagram.com/reel/${code}/`;
  const order: EngineId[] = engine === "auto" ? ["instagram", "cobalt", "public"] : [engine];
  const errors: string[] = [];
  for (const e of order) {
    try {
      const res = e === "instagram" ? await viaSession(code) : e === "cobalt" ? await viaCobalt(clean) : await viaPublic(code);
      if (res) return res;
      errors.push(`${e}: no media`);
    } catch (err) {
      const cause = err instanceof Error && err.cause ? ` (${(err.cause as Error).message || String(err.cause)})` : "";
      errors.push(`${e}: ${err instanceof Error ? err.message : String(err)}${cause}`);
    }
  }
  const st = engineStatus();
  const hint = !st.instagram
    ? " Instagram ab bina login ke reel nahi deta — Vercel (Settings → Environment Variables) mein IG_SESSIONID set karo (docs/PROJECT_GUIDE.md → Link se MP3)."
    : " Reel private ho sakti hai, ya session expire ho gaya.";
  throw new Error(`Audio nahi mila (${errors.join("; ")}).${hint}`);
}

/** Hosts the media proxy may fetch from. */
export function proxyAllowed(u: URL): boolean {
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  if (h.endsWith(".cdninstagram.com") || h.endsWith(".fbcdn.net")) return true;
  const cobalt = process.env.COBALT_API_URL;
  if (cobalt) {
    try {
      if (h === new URL(cobalt).hostname.toLowerCase()) return true;
    } catch {}
  }
  return false;
}

export const PROXY_HEADERS = { "User-Agent": UA, Referer: "https://www.instagram.com/" };
