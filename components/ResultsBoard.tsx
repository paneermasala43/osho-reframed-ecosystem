"use client";

import { useEffect, useRef, useState } from "react";
import { formatBytes, formatTime } from "@/lib/audio";
import { charCount, POST_LIMITS } from "@/lib/captions";
import { downloadBlob, getMedia } from "@/lib/mediaStore";
import { PLATFORMS } from "@/lib/platforms";
import { afterDownload, discardResult, loadResults, onResultsChange, ReelResult, updateCaption } from "@/lib/results";
import type { RenderOutput } from "@/lib/store";
import { useStudio } from "@/lib/store";
import type { PlatformId } from "@/lib/types";
import { Button } from "./ui";

const FILE_TAG: Record<PlatformId, string> = { instagram: "IG-Reel", youtube: "YT-Shorts", facebook: "FB-Reel" };
/** Order of the three cards inside every group. */
const ORDER: PlatformId[] = ["instagram", "facebook", "youtube"];

const HINT: Record<PlatformId, string> = {
  youtube: "YouTube Shorts title: max 100 characters, hashtags samet.",
  instagram: "Instagram: max 2200 characters, 5 hashtags.",
  facebook: "Facebook Reels: chhota caption best chalta hai.",
};

interface Props {
  /** videos of the render that just finished (still in memory: player keeps working after the file is deleted) */
  live: RenderOutput[];
  liveCode: string | null;
  username: string;
  /** rewrite captions — only offered for the reel currently loaded in the studio */
  onRegenerate?: (code: string) => void;
  regenerating?: boolean;
}

/**
 * Final page: every finished reel as a numbered group (1 = first made, newest on top).
 * Each group shows its 3 platform videos big, with Download and the caption + copy button
 * right under each video — nothing has to be fetched from the Media Tray.
 */
export default function ResultsBoard({ live, liveCode, username, onRegenerate, regenerating }: Props) {
  const [results, setResults] = useState<ReelResult[]>([]);
  const [urls, setUrls] = useState<Record<string, { url: string; size: number }>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const loading = useRef(new Set<string>());
  const refreshMedia = useStudio((s) => s.refreshMedia);

  useEffect(() => {
    const load = () => setResults(loadResults());
    load();
    return onResultsChange(load);
  }, []);

  // object URLs for the stored videos (kept for this session even after the file is deleted)
  useEffect(() => {
    for (const r of results)
      for (const v of r.videos) {
        if (urls[v.mediaId] || loading.current.has(v.mediaId) || r.downloaded[v.id]) continue;
        if (r.code === liveCode && live.some((o) => o.id === v.id)) continue;
        loading.current.add(v.mediaId);
        void getMedia(v.mediaId).then((m) => {
          if (m) setUrls((u) => ({ ...u, [v.mediaId]: { url: URL.createObjectURL(m.blob), size: m.size } }));
        });
      }
  }, [results, urls, live, liveCode]);

  if (!results.length) return null;

  // numbering by creation time: the first reel made is 1
  const numbered = [...results].sort((a, b) => a.at - b.at).map((r, i) => ({ r, n: i + 1 }));
  const shown = [...numbered].reverse();

  function videoFor(r: ReelResult, id: PlatformId) {
    const v = r.videos.find((x) => x.id === id);
    if (!v) return null;
    const mem = r.code === liveCode ? live.find((o) => o.id === id) : undefined;
    const src = mem ? { url: mem.url, size: mem.video.size, blob: mem.video as Blob | null } : urls[v.mediaId] ? { ...urls[v.mediaId], blob: null } : null;
    return { v, src, cover: mem?.cover ?? null };
  }

  async function download(r: ReelResult, id: PlatformId) {
    const item = videoFor(r, id);
    if (!item) return;
    const base = `${FILE_TAG[id]}-${username || "video"}-${r.code.slice(0, 11)}`;
    const blob = item.src?.blob ?? (await getMedia(item.v.mediaId))?.blob ?? (item.src ? await fetch(item.src.url).then((x) => x.blob()) : null);
    if (!blob) return;
    downloadBlob(blob, `${base}.mp4`);
    // downloaded → the file leaves the tool; the player and caption stay on this page
    setTimeout(() => void afterDownload(item.v.mediaId).then(refreshMedia), 1500);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">Final videos · {results.length} reel{results.length > 1 ? "s" : ""}</h2>
        <span className="text-[11px] text-muted">Naya sabse upar · har video ke neeche uska caption</span>
      </div>

      {shown.map(({ r, n }) => {
        const allDone = r.videos.length > 0 && r.videos.every((v) => r.downloaded[v.id]);
        return (
          <section key={r.code} className="rounded-2xl border border-accent/40 bg-accent/5 p-3 sm:p-4">
            <header className="mb-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-lg font-black text-black">{n}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{r.title || (r.manual ? `Video ${n}` : `Reel ${r.code}`)}</p>
                  <p className="text-[11px] text-muted">
                    {new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {!r.manual && <span className="break-all"> · instagram.com/reel/{r.code}</span>}
                    {allDone && <span className="text-emerald-400"> · teeno download ho gaye ✓</span>}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-end gap-x-5 gap-y-1">
                {onRegenerate && r.code === liveCode && (
                  <button disabled={regenerating} onClick={() => onRegenerate(r.code)} className="text-xs font-semibold text-accent disabled:opacity-50">
                    {regenerating ? "Captions likhe ja rahe hain…" : "↻ Captions dobara likho"}
                  </button>
                )}
                <button
                  onClick={() => {
                    if (confirm(`Reel ${n} ko is page se hatana hai? (videos aur caption hat jayenge)`)) void discardResult(r.code).then(refreshMedia);
                  }}
                  className="text-xs text-muted hover:text-red-400"
                >
                  ✕ Hatao
                </button>
              </div>
            </header>

            <div className="grid gap-4 md:grid-cols-3">
              {ORDER.filter((id) => r.videos.some((v) => v.id === id)).map((id) => {
                const p = PLATFORMS.find((x) => x.id === id)!;
                const item = videoFor(r, id)!;
                const done = !!r.downloaded[id];
                const text = r.captions?.[id] ?? "";
                const key = `${r.code}:${id}`;
                return (
                  <div key={id} className="rounded-xl border border-line bg-panel p-3">
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <b>
                        {n} · {p.label}
                      </b>
                      <span className="text-[11px] text-muted">
                        {formatTime(item.v.length)}
                        {item.src ? ` · ${formatBytes(item.src.size)}` : ""}
                      </span>
                    </div>
                    {item.src ? (
                      <video src={item.src.url} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-lg bg-black" />
                    ) : (
                      <div className="grid aspect-[9/16] w-full place-items-center rounded-lg bg-black p-4 text-center text-xs text-muted">
                        {done ? "✓ Download ho chuka — file tool se hata di gayi" : "Video load ho raha hai…"}
                      </div>
                    )}
                    <Button className="mt-3 w-full" disabled={!item.src && done} onClick={() => void download(r, id)}>
                      {done ? "✓ Downloaded · dobara" : `⬇ Download ${p.label}`}
                    </Button>
                    {item.cover && (
                      <Button variant="ghost" className="mt-2 w-full text-xs" onClick={() => downloadBlob(item.cover!, `${FILE_TAG[id]}-${username || "video"}-cover.png`)}>
                        Cover / thumbnail PNG
                      </Button>
                    )}
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="font-semibold">Caption + hashtags</span>
                        <span className={charCount(text) > POST_LIMITS[id] ? "text-red-400" : "text-muted"}>
                          {charCount(text)}/{POST_LIMITS[id] === 600 ? "∞" : POST_LIMITS[id]}
                        </span>
                      </div>
                      <div className="relative">
                        <textarea
                          value={text}
                          placeholder="Caption likha ja raha hai…"
                          onChange={(e) => updateCaption(r.code, id, e.target.value)}
                          rows={id === "youtube" ? 3 : 7}
                          className="w-full resize-y rounded-md border border-line bg-black p-2 pr-10 text-xs leading-relaxed outline-none focus:border-accent"
                        />
                        <button
                          title="Copy"
                          aria-label="Caption copy karo"
                          onClick={() => {
                            void navigator.clipboard.writeText(text).catch(() => {});
                            setCopied(key);
                            setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
                          }}
                          className={`absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-md border ${
                            copied === key ? "border-emerald-600 bg-emerald-950 text-emerald-400" : "border-line bg-[#15110b] text-accent hover:border-accent"
                          }`}
                        >
                          {copied === key ? (
                            <span className="text-sm">✓</span>
                          ) : (
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="9" y="9" width="12" height="12" rx="2" />
                              <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                            </svg>
                          )}
                        </button>
                      </div>
                      <p className="mt-1 text-[10px] text-muted">{HINT[id]}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
