"use client";

import { useStudio } from "./store";

/**
 * Content calendar: the reels of one Instagram account, spread over days
 * (N per day from a start date). Saved in localStorage so it survives reloads.
 */
export interface CalReel {
  code: string;
  taken: number;
  caption: string;
  duration: number;
  views: number;
}

export interface CalState {
  username: string;
  fullName: string;
  reels: CalReel[]; // newest first, as Instagram returns them
  perDay: number;
  start: string; // YYYY-MM-DD
  order: "old" | "new";
  fetchedAt: number;
}

export interface DoneInfo {
  at: number;
  ok: boolean;
  error?: string;
  captions?: { instagram: string; youtube: string; facebook: string };
  /** how many times this reel failed (after 3 it is skipped for good) */
  fails?: number;
}

const KEY = "ore.calendar";
const DONE_KEY = "ore.calendar.done";
const EVENT = "ore-calendar-change";

export function todayISO(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export function loadCal(): CalState | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

export function saveCal(c: CalState | null) {
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function loadDone(): Record<string, DoneInfo> {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) || "{}");
  } catch {
    return {};
  }
}

export function markDone(code: string, info: DoneInfo) {
  const d = loadDone();
  d[code] = info;
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(d));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function unmarkDone(code: string) {
  const d = loadDone();
  delete d[code];
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(d));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function onCalendarChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

export interface CalDay {
  date: string; // YYYY-MM-DD
  reels: CalReel[];
}

export function buildDays(c: CalState): CalDay[] {
  const list = c.order === "old" ? [...c.reels].reverse() : c.reels;
  const per = Math.max(1, c.perDay);
  const days: CalDay[] = [];
  const start = new Date(`${c.start}T00:00:00`);
  for (let i = 0; i * per < list.length; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push({ date: todayISO(d), reels: list.slice(i * per, i * per + per) });
  }
  return days;
}

export function reelUrl(code: string) {
  return `https://www.instagram.com/reel/${code}/`;
}

/** Start the one-click pipeline for these reels (first one now, the rest queued). */
export function startAutopilot(codes: string[]) {
  if (!codes.length) return;
  const st = useStudio.getState();
  if (st.autopilot || st.rendering) return;
  st.setAutopilot({ code: codes[0], stage: "fetch", label: "Shuru ho raha hai…", queue: codes.slice(1) });
}

/** Called when a pipeline item finishes (or fails): record it and continue with the queue. */
export function autopilotNext(info: DoneInfo) {
  const st = useStudio.getState();
  const a = st.autopilot;
  if (!a) return;
  markDone(a.code, info.ok ? info : { ...info, fails: (loadDone()[a.code]?.fails ?? 0) + 1 });
  if (a.queue.length) st.setAutopilot({ code: a.queue[0], stage: "fetch", label: "Agla reel…", queue: a.queue.slice(1) });
  else st.setAutopilot(null);
}
