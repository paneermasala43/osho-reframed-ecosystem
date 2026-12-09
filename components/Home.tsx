"use client";

import { useEffect, useState } from "react";
import { loadDone, onCalendarChange, saveCal, startAutopilot, unmarkDone } from "@/lib/calendar";
import { downloadBlob, getMedia } from "@/lib/mediaStore";
import { codeFromLink, discardResult, loadResults, markDownloaded, onResultsChange, ReelResult, todaysReels, Today } from "@/lib/results";
import { useStudio } from "@/lib/store";
import type { PlatformId } from "@/lib/types";

const PLAT: Record<PlatformId, { name: string; tag: string; limit: string }> = {
  instagram: { name: "Instagram Reel", tag: "IG-Reel", limit: "max 2200" },
  youtube: { name: "YouTube Shorts", tag: "YT-Shorts", limit: "max 100" },
  facebook: { name: "Facebook Reel", tag: "FB-Reel", limit: "chhota best" },
};

const STAGES = [
  { id: "fetch", label: "Reel se MP3" },
  { id: "scenes", label: "Transcription + AI scenes, hook" },
  { id: "images", label: "AI paintings" },
  { id: "render", label: "Teeno videos + captions" },
] as const;

export default function Home() {
  const autopilot = useStudio((s) => s.autopilot);
  const setView = useStudio((s) => s.setView);
  const [today, setToday] = useState<Today | null>(null);
  const [done, setDone] = useState<ReturnType<typeof loadDone>>({});
  const [results, setResults] = useState<ReelResult[]>([]);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState("");
  const [again, setAgain] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setToday(todaysReels());
      setDone(loadDone());
      setResults(loadResults());
    };
    sync();
    const a = onCalendarChange(sync);
    const b = onResultsChange(sync);
    return () => {
      a();
      b();
    };
  }, []);

  const busy = !!autopilot;
  const todayLeft = today ? today.codes.filter((c) => !done[c]?.ok) : [];
  const todayFailed = today ? today.codes.filter((c) => done[c] && !done[c].ok) : [];

  function openSetup() {
    useStudio.getState().setStep(1);
    setView("advanced");
    window.scrollTo(0, 0);
  }

  /** The page stays linked (saved in this browser) until the user unlinks it here. */
  function unlinkPage() {
    if (!today) return;
    const left = today.total - today.made;
    if (!window.confirm(`@${today.username} ko unlink karein?${left > 0 ? ` Abhi ${left} reels baaki hain.` : ""}\n\nJo reels ban chuke hain wo yaad rahenge (kabhi repeat nahi honge).`)) return;
    saveCal(null);
    try {
      localStorage.removeItem("ore.daily");
    } catch {}
    openSetup();
  }

  function makeFromLink(force = false) {
    setMsg("");
    const code = codeFromLink(link.trim());
    if (!code) return setMsg("Ye Instagram reel ka link nahi lag raha. Aisa hona chahiye: instagram.com/reel/…");
    if (done[code]?.ok && !force) {
      setAgain(code);
      return setMsg(`Ye reel ${new Date(done[code].at).toLocaleDateString("hi-IN")} ko pehle hi ban chuki hai.`);
    }
    if (force) unmarkDone(code);
    setAgain(null);
    setLink("");
    startAutopilot([code]);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* 1. today's reels from the connected page */}
      <section className="rounded-2xl border border-line bg-panel p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">Aaj ke videos</p>
            {today ? (
              <>
                <p className="mt-1 text-sm">
                  <b>@{today.username}</b> <span className="text-muted">· {today.made}/{today.total} ban chuke</span>
                </p>
                <button disabled={busy} onClick={unlinkPage} className="mt-1 text-[11px] font-semibold text-red-500 hover:underline disabled:opacity-40">
                  Unlink page · naya page add karo
                </button>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">Abhi koi Instagram page juda nahi hai.</p>
            )}
          </div>
          {!today && (
            <button onClick={openSetup} className="shrink-0 text-xs font-semibold text-accent">
              Page jodo →
            </button>
          )}
        </div>

        {today && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {today.codes.map((c, i) => {
                const d = done[c];
                const now = autopilot?.code === c;
                return (
                  <div key={c} className="rounded-lg border border-line px-3 py-2 text-xs">
                    <p className="font-semibold">Video {i + 1}</p>
                    <p className={d ? (d.ok ? "text-emerald-500" : "text-red-400") : now ? "text-accent" : "text-muted"}>
                      {d ? (d.ok ? "✓ Ban gaya" : "✕ Nahi bana") : now ? "Ban raha hai…" : autopilot?.queue.includes(c) ? "Line mein" : "Baaki"}
                    </p>
                  </div>
                );
              })}
            </div>
            {today.codes.length === 0 ? (
              <p className="mt-4 text-sm text-muted">Is page ke saare reels ban chuke 🎉 Naya page jodo.</p>
            ) : todayLeft.length === 0 ? (
              <p className="mt-4 rounded-lg bg-emerald-500/10 px-3 py-2.5 text-center text-sm font-semibold text-emerald-500">
                ✓ Aaj ke {today.codes.length} videos ban gaye. Kal naye {today.codes.length} aayenge.
              </p>
            ) : (
              <button
                disabled={busy}
                onClick={() => startAutopilot(todayLeft)}
                className="mt-4 w-full rounded-xl bg-accent py-3.5 text-base font-bold text-black transition hover:brightness-110 disabled:opacity-40"
              >
                {todayFailed.length === todayLeft.length
                  ? `↻ Dobara try karo (${todayLeft.length})`
                  : `▶ Aaj ke ${todayLeft.length} video${todayLeft.length > 1 ? "s" : ""} banao`}
              </button>
            )}
            {!busy && todayFailed.length > 0 && (
              <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-500">
                <p className="font-semibold">Kyun nahi bana:</p>
                {[...new Set(todayFailed.map((c) => done[c].error || "Pata nahi chala"))].map((e) => (
                  <p key={e} className="mt-0.5">{e}</p>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* 2. any single link */}
      <section className="rounded-2xl border border-line bg-panel p-5">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">Ya koi bhi reel link</p>
        <div className="mt-3 flex gap-2">
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !busy && makeFromLink()}
            placeholder="https://www.instagram.com/reel/…"
            className="min-w-0 flex-1 rounded-xl border border-line bg-background px-3 py-3 text-sm outline-none focus:border-accent"
          />
          <button
            disabled={busy || !link.trim()}
            onClick={() => makeFromLink()}
            className="rounded-xl bg-accent px-5 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-40"
          >
            Banao
          </button>
        </div>
        {msg && (
          <p className="mt-2 text-xs text-red-400">
            {msg}{" "}
            {again && (
              <button onClick={() => makeFromLink(true)} className="font-semibold text-accent underline">
                Phir bhi banao
              </button>
            )}
          </p>
        )}
      </section>

      {/* 3. live progress */}
      {autopilot && (
        <section className="rounded-2xl border border-accent/50 bg-panel p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold">
              Ban raha hai… <span className="font-normal text-muted">reel {autopilot.code}</span>
              {autopilot.queue.length > 0 && <span className="font-normal text-accent"> · {autopilot.queue.length} aur line mein</span>}
            </p>
            <button onClick={() => useStudio.getState().setAutopilot(null)} className="text-xs font-semibold text-red-400">
              Stop
            </button>
          </div>
          <ol className="mt-4 space-y-2.5">
            {STAGES.map((s, i) => {
              const cur = STAGES.findIndex((x) => x.id === autopilot.stage);
              const state = i < cur ? "done" : i === cur ? "now" : "next";
              return (
                <li key={s.id} className="flex items-start gap-3 text-sm">
                  <span
                    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                      state === "done" ? "bg-emerald-500 text-white" : state === "now" ? "bg-accent text-black" : "border border-line text-muted"
                    }`}
                  >
                    {state === "done" ? "✓" : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={state === "next" ? "text-muted" : ""}>{s.label}</span>
                    {state === "now" && <span className="block truncate text-xs text-muted">{autopilot.label}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-[11px] text-muted">Ye tab khula rakho. Ek video mein lagbhag 6–9 min lagte hain.</p>
        </section>
      )}

      {/* 4. ready to download */}
      {results.map((r) => (
        <ResultCard key={r.code} r={r} />
      ))}

      {!autopilot && !results.length && (
        <p className="pt-2 text-center text-xs text-muted">Bane hue videos yahan aayenge. Download karte hi tool se apne aap hat jaayenge.</p>
      )}
    </div>
  );
}

function ResultCard({ r }: { r: ReelResult }) {
  const [copied, setCopied] = useState<PlatformId | null>(null);
  const [missing, setMissing] = useState("");

  async function download(id: PlatformId) {
    const v = r.videos.find((x) => x.id === id);
    if (!v) return;
    const m = await getMedia(v.mediaId);
    if (!m) setMissing("Ye file ab tool mein nahi hai (shayad pehle hi download ho chuki).");
    else downloadBlob(m.blob, `${PLAT[id].tag}-${r.code}.mp4`);
    // small delay so the browser starts the download before the file is wiped
    setTimeout(() => void markDownloaded(r.code, id), 1500);
  }

  async function downloadAll() {
    for (const v of r.videos) {
      if (r.downloaded[v.id]) continue;
      await download(v.id);
      await new Promise((s) => setTimeout(s, 900));
    }
  }

  const left = r.videos.filter((v) => !r.downloaded[v.id]).length;

  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold">✓ Videos taiyaar</p>
          <p className="text-[11px] text-muted">reel {r.code}</p>
        </div>
        {r.cleaned ? (
          <button onClick={() => void discardResult(r.code)} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold">
            Ho gaya ✓ hatao
          </button>
        ) : (
          <button onClick={() => void downloadAll()} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-black hover:brightness-110">
            ⬇ Teeno download ({left})
          </button>
        )}
      </div>
      <div className="mt-4 space-y-4">
        {r.videos.map((v) => (
          <div key={v.id} className="rounded-xl border border-line p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">
                {PLAT[v.id].name} <span className="font-normal text-muted">· {Math.round(v.length)}s</span>
              </p>
              {r.downloaded[v.id] ? (
                <span className="text-xs font-semibold text-emerald-500">✓ Downloaded</span>
              ) : (
                <button onClick={() => void download(v.id)} className="rounded-lg border border-accent px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent hover:text-black">
                  ⬇ Download
                </button>
              )}
            </div>
            <div className="relative mt-2">
              <textarea
                readOnly
                value={r.captions[v.id] ?? ""}
                rows={v.id === "youtube" ? 2 : 5}
                className="w-full resize-none rounded-lg border border-line bg-background p-2.5 pr-11 text-xs leading-relaxed outline-none"
              />
              <button
                title="Copy"
                aria-label="Caption copy karo"
                onClick={() => {
                  void navigator.clipboard.writeText(r.captions[v.id] ?? "").catch(() => {});
                  setCopied(v.id);
                  setTimeout(() => setCopied(null), 1800);
                }}
                className={`absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-md border ${
                  copied === v.id ? "border-emerald-500 text-emerald-500" : "border-line text-accent hover:border-accent"
                } bg-panel`}
              >
                {copied === v.id ? (
                  "✓"
                ) : (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="12" height="12" rx="2" />
                    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                  </svg>
                )}
              </button>
            </div>
            <p className="text-[10px] text-muted">
              {[...(r.captions[v.id] ?? "")].length} characters · {PLAT[v.id].limit}
            </p>
          </div>
        ))}
      </div>
      {missing && <p className="mt-2 text-xs text-red-400">{missing}</p>}
      {r.cleaned ? (
        <p className="mt-3 text-[11px] text-emerald-500">
          ✓ Teeno download ho gaye. Videos aur MP3 tool se hat gaye. Captions copy kar lo; ye card kal apne aap hat jayega.
        </p>
      ) : (
        <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-muted">
          <span>Teeno download hote hi is reel ke videos + MP3 tool se apne aap hat jaayenge.</span>
          <button onClick={() => void discardResult(r.code)} className="shrink-0 text-red-400">
            Hata do
          </button>
        </div>
      )}
    </section>
  );
}
