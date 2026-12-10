"use client";

import { loadCal, loadDone, markDone, todayISO } from "./calendar";
import { deleteMedia, listMedia } from "./mediaStore";
import type { PlatformId } from "./types";

/**
 * Finished one-click videos waiting to be downloaded. Only small metadata lives in
 * localStorage; the MP4s stay in IndexedDB until all three are downloaded, then the
 * reel's videos + MP3 are deleted automatically so nothing piles up in the tool.
 */
export interface ReelResult {
  code: string;
  at: number;
  audioId?: string;
  videos: { id: PlatformId; mediaId: string; length: number }[];
  captions: Record<PlatformId, string>;
  downloaded: Partial<Record<PlatformId, boolean>>;
  /** files already deleted; only the captions are kept until the card is closed (or the next day) */
  cleaned?: boolean;
  /** short label shown on the final page (hook / first line) */
  title?: string;
  /** made by hand (not from the calendar) — never written to the calendar's done-map */
  manual?: boolean;
}

const KEY = "ore.results";
const DAILY_KEY = "ore.daily";
export const PER_DAY = 2;
const EVENT = "ore-results-change";

export function loadResults(): ReelResult[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function save(list: ReelResult[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function onResultsChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

export function addResult(r: ReelResult) {
  save([r, ...loadResults().filter((x) => x.code !== r.code)]);
}

/** Mark one platform downloaded; when all are downloaded, wipe the reel's files. Returns true if wiped. */
export async function markDownloaded(code: string, id: PlatformId): Promise<boolean> {
  const list = loadResults();
  const r = list.find((x) => x.code === code);
  if (!r) return false;
  r.downloaded[id] = true;
  const all = r.videos.every((v) => r.downloaded[v.id]);
  if (!all) {
    save(list);
    return false;
  }
  await wipe(r);
  r.cleaned = true;
  save(list);
  return true;
}

async function wipe(r: ReelResult) {
  for (const v of r.videos) await deleteMedia(v.mediaId).catch(() => {});
  if (r.audioId) await deleteMedia(r.audioId).catch(() => {});
  if (r.manual) return;
  const d = loadDone()[r.code];
  // keep "this reel was made" (so it never repeats) + its small caption text
  markDone(r.code, { at: d?.at ?? Date.now(), ok: true, captions: d?.captions ?? r.captions });
}

/**
 * A video was downloaded: remove it from the tool. When all videos of a one-click reel
 * are downloaded, its MP3 is removed too.
 */
export async function afterDownload(mediaId: string) {
  const r = loadResults().find((x) => x.videos.some((v) => v.mediaId === mediaId));
  if (r) {
    const v = r.videos.find((x) => x.mediaId === mediaId)!;
    // the reel stays on the final page (captions keep showing) until it is closed or the day ends
    await markDownloaded(r.code, v.id);
  }
  await deleteMedia(mediaId).catch(() => {});
}

/** Edit one platform's caption of a finished reel. */
export function updateCaption(code: string, id: PlatformId, text: string) {
  const list = loadResults();
  const r = list.find((x) => x.code === code);
  if (!r) return;
  r.captions = { ...r.captions, [id]: text };
  save(list);
}

/** Replace all captions of a finished reel (after "Captions dobara likho"). */
export function setCaptions(code: string, captions: Record<PlatformId, string>) {
  const list = loadResults();
  const r = list.find((x) => x.code === code);
  if (!r) return;
  r.captions = captions;
  save(list);
}

export async function discardResult(code: string) {
  const list = loadResults();
  const r = list.find((x) => x.code === code);
  if (r) await wipe(r);
  save(list.filter((x) => x.code !== code));
}

/**
 * House-keeping on start: any stored file that no pending result needs and that is older
 * than 2 days is removed, so the browser storage never fills up.
 */
export async function autoClean() {
  const dayStart = new Date(new Date().toDateString()).getTime();
  const list = loadResults();
  const stale = list.filter((r) => r.cleaned && r.at < dayStart);
  if (stale.length) save(list.filter((r) => !stale.includes(r)));
  const keep = new Set(loadResults().flatMap((r) => [r.audioId, ...r.videos.map((v) => v.mediaId)]).filter(Boolean) as string[]);
  const old = Date.now() - 2 * 86400_000;
  for (const m of await listMedia()) if (!keep.has(m.id) && m.createdAt < old) await deleteMedia(m.id).catch(() => {});
}

/** Reel shortcode from any Instagram link (reel / reels / p / tv). */
export function codeFromLink(link: string): string | null {
  return link.match(/instagram\.com\/(?:[^/]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]{5,})/i)?.[1] ?? null;
}

export interface Today {
  date: string;
  codes: string[];
  username: string;
  total: number;
  made: number;
}

/**
 * Today's reels from the connected page: the next PER_DAY reels never made before
 * (oldest first by default). Fixed for the whole day once picked.
 */
export function todaysReels(): Today | null {
  const cal = loadCal();
  if (!cal?.reels.length) return null;
  const done = loadDone();
  const date = todayISO();
  const list = (cal.order === "new" ? cal.reels : [...cal.reels].reverse()).map((r) => r.code);
  const made = list.filter((c) => done[c]?.ok).length;
  let saved: { date: string; user: string; codes: string[] } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(DAILY_KEY) || "null");
  } catch {}
  if (saved && saved.date === date && saved.user === cal.username && saved.codes.length)
    return { date, codes: saved.codes, username: cal.username, total: list.length, made };
  // a reel that was made is never picked again; a failing one gets 3 chances, then it is skipped
  const codes = list.filter((c) => !done[c]?.ok && (done[c]?.fails ?? 0) < 3).slice(0, PER_DAY);
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify({ date, user: cal.username, codes }));
  } catch {}
  return { date, codes, username: cal.username, total: list.length, made };
}
