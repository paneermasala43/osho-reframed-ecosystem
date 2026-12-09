"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/audio";
import {
  buildDays,
  CalReel,
  CalState,
  DoneInfo,
  loadCal,
  loadDone,
  onCalendarChange,
  reelUrl,
  saveCal,
  startAutopilot,
  todayISO,
  unmarkDone,
} from "@/lib/calendar";
import { bookmarkletCode } from "@/lib/bookmarklet";
import { useStudio } from "@/lib/store";
import { Button, Card, Notice, Progress } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEK = ["Ravi", "Som", "Mangal", "Budh", "Guru", "Shukra", "Shani"];
const MAX_PAGES = 40; // ~1300 posts

function dayLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return { day: d.getDate(), month: MONTHS[d.getMonth()], week: WEEK[d.getDay()] };
}

export default function ContentCalendar() {
  const autopilot = useStudio((s) => s.autopilot);
  const rendering = useStudio((s) => s.rendering);
  const [cal, setCal] = useState<CalState | null>(null);
  const [done, setDone] = useState<Record<string, DoneInfo>>({});
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState<null | { label: string; pct: number }>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string>("");
  const [today, setToday] = useState("");
  const [copied, setCopied] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [graph, setGraph] = useState<boolean | null>(null);
  const [bmCode, setBmCode] = useState("");
  const [imported, setImported] = useState("");
  const bmRef = useRef<HTMLAnchorElement>(null);
  const [pasted, setPasted] = useState("");
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      setCal(loadCal());
      setDone(loadDone());
    };
    sync();
    setToday(todayISO());
    const c = loadCal();
    if (c) setUsername(c.username);
    setBmCode(bookmarkletCode(location.origin));
    fetch("/api/extract")
      .then((r) => r.json())
      .then((j) => setGraph(!!j?.engines?.graph))
      .catch(() => setGraph(false));
    // reels sent by the 1-click bookmark: #ore-links=username:code1,code2,…
    const m = location.hash.match(/^#ore-links=([^:]+):([A-Za-z0-9_,-]+)/);
    if (m) {
      const name = decodeURIComponent(m[1]).toLowerCase();
      const codes = [...new Set(m[2].split(",").filter((x) => x.length >= 5))];
      history.replaceState(null, "", location.pathname + location.search);
      if (codes.length && c && c.username !== name) {
        setError(`Ek page pehle se juda hai: @${c.username}. @${name} jodne ke liye pehle neeche laal "Unlink page" dabao, phir bookmark dobara dabao.`);
        useStudio.getState().setStep(1);
      } else if (codes.length) {
        const prev = c?.username === name ? c : null;
        const now = Math.floor(Date.now() / 1000);
        const old = new Map(prev?.reels.map((r) => [r.code, r]));
        const reels: CalReel[] = codes.map((code, i) => old.get(code) ?? { code, taken: now - i, caption: "", duration: 0, views: 0 });
        saveCal({
          username: name,
          fullName: prev?.fullName ?? "",
          reels,
          perDay: prev?.perDay ?? 2,
          start: prev?.start ?? todayISO(),
          order: prev?.order ?? "old",
          fetchedAt: Date.now(),
        });
        sync(); // the change event fired before the listener below exists
        setUsername(name);
        setImported(`@${name} ke ${codes.length} reels calendar mein aa gaye ✓`);
      }
    }
    return onCalendarChange(sync);
  }, []);

  // React blocks javascript: URLs in JSX, so the bookmark link's href is set directly
  useEffect(() => {
    if (bmCode) bmRef.current?.setAttribute("href", bmCode);
  }, [bmCode, helpOpen]);

  const days = useMemo(() => (cal ? buildDays(cal) : []), [cal]);
  const day = days.find((d) => d.date === selected) ?? days.find((d) => d.date >= today) ?? days[days.length - 1];

  // keep the selected day visible in the strip
  useEffect(() => {
    stripRef.current?.querySelector<HTMLElement>(`[data-date="${day?.date}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [day?.date, days.length]);

  async function load() {
    const name = username.replace(/^@/, "").trim().toLowerCase();
    if (!name) return;
    const linked = loadCal();
    if (linked && linked.username !== name) {
      setError(`Ek page pehle se juda hai: @${linked.username}. Naya page jodne ke liye pehle neeche laal "Unlink page" dabao.`);
      return;
    }
    setError("");
    const all: CalReel[] = [];
    let userId: string | null = null;
    let fullName = "";
    let cursor: string | null = null;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        setLoading({ label: `@${name} ke reels aa rahe hain… ${all.length} mile`, pct: Math.min(95, 5 + page * 6) });
        const q = new URLSearchParams({ username: name });
        if (userId) q.set("userId", userId);
        if (cursor) q.set("cursor", cursor);
        const r = await fetch(`/api/profile?${q}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (all.length) break; // keep what we already have
          throw new Error(j.error || `Server error ${r.status}`);
        }
        userId = j.userId;
        fullName ||= j.fullName || "";
        for (const it of j.reels as CalReel[]) if (!all.some((x) => x.code === it.code)) all.push(it);
        cursor = j.next;
        if (!cursor) break;
        await new Promise((res) => setTimeout(res, 700)); // gentle on Instagram
      }
      if (!all.length) throw new Error("Is account par koi video/reel nahi mila.");
      const prev = cal?.username === name ? cal : null;
      const next: CalState = {
        username: name,
        fullName,
        reels: all,
        perDay: prev?.perDay ?? 2,
        start: prev?.start ?? todayISO(),
        order: prev?.order ?? "old",
        fetchedAt: Date.now(),
      };
      saveCal(next);
      setSelected(prev ? selected : todayISO());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/rok diya|429/.test(msg)) {
        setError("Instagram hamare server ko poore page ki list nahi deta. Neeche wala 1-click bookmark use karo — 1 baar lagao, phir bas page kholo aur dabao.");
        setHelpOpen(true);
      } else setError(msg);
    } finally {
      setLoading(null);
    }
  }

  /** Backup when Instagram blocks profile listing: build the calendar from pasted reel links. */
  function fromLinks() {
    const codes: string[] = [];
    for (const m of pasted.matchAll(/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})/gi))
      if (!codes.includes(m[1])) codes.push(m[1]);
    if (!codes.length) {
      setError("Koi Instagram reel link nahi mila. Ek line mein ek link daalo.");
      return;
    }
    const linked = loadCal();
    if (linked && linked.username !== "links") {
      setError(`Ek page pehle se juda hai: @${linked.username}. Naya page jodne ke liye pehle neeche laal "Unlink page" dabao.`);
      return;
    }
    setError("");
    // stored newest-first; "Purane pehle" then shows them in the pasted order
    const reels: CalReel[] = codes.map((code, i) => ({ code, taken: i, caption: `Reel ${i + 1}`, duration: 0, views: 0 })).reverse();
    const prev = cal?.username === "links" ? cal : null;
    const known = new Set(prev?.reels.map((r) => r.code));
    const merged = prev ? [...reels.filter((r) => !known.has(r.code)), ...prev.reels] : reels;
    saveCal({
      username: "links",
      fullName: "Paste kiye links",
      reels: merged,
      perDay: prev?.perDay ?? 2,
      start: prev?.start ?? todayISO(),
      order: "old",
      fetchedAt: Date.now(),
    });
    setPasted("");
    setPasteOpen(false);
  }

  /** The page stays linked (saved in this browser) until the user unlinks it here. */
  function unlinkPage() {
    if (!cal) return;
    const left = cal.reels.filter((r) => !done[r.code]?.ok).length;
    const name = cal.username === "links" ? "Paste kiye links" : `@${cal.username}`;
    if (!window.confirm(`${name} ko unlink karein?${left > 0 ? ` Abhi ${left} reels baaki hain.` : ""}

Jo reels ban chuke hain wo yaad rahenge (kabhi repeat nahi honge).`)) return;
    saveCal(null);
    setUsername("");
    setImported("");
    setError("");
  }

  function update(p: Partial<CalState>) {
    if (cal) saveCal({ ...cal, ...p });
  }

  const busy = !!autopilot || rendering;
  const doneCount = cal ? cal.reels.filter((r) => done[r.code]?.ok).length : 0;

  return (
    <Card
      title="📅 Content Calendar · Instagram page se roz ke videos"
      right={cal ? <span className="text-[11px] text-muted">{doneCount}/{cal.reels.length} bane</span> : null}
    >
      <div className="flex gap-2">
        <div className="flex flex-1 items-center rounded-lg border border-line bg-black pl-3 focus-within:border-accent">
          <span className="text-sm text-muted">@</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !loading && load()}
            placeholder="instagram username"
            className="w-full bg-transparent px-1.5 py-3 text-sm outline-none"
            disabled={!!loading}
            autoCapitalize="none"
          />
        </div>
        <Button disabled={!!loading || !username.trim()} onClick={load}>
          {cal && cal.username === username.replace(/^@/, "").trim().toLowerCase() ? "Refresh" : "Load"}
        </Button>
      </div>
      {imported && <Notice kind="ok">{imported}</Notice>}
      {graph === false && (
        <div className="mt-3 rounded-xl border border-accent/40 bg-accent/5 p-3">
          <button onClick={() => setHelpOpen(!helpOpen)} className="w-full text-left text-xs font-bold text-accent">
            {helpOpen ? "▾" : "▸"} 📌 1-click: Instagram page se saare reels laao (sirf ek baar setup)
          </button>
          {helpOpen && (
            <div className="mt-2 space-y-3 text-[11px] leading-relaxed text-muted">
              <div>
                <p className="font-semibold text-foreground">Laptop / PC (Chrome)</p>
                <ol className="list-decimal pl-4">
                  <li>
                    Bookmarks bar dikhao: <b>Ctrl+Shift+B</b>.
                  </li>
                  <li>
                    Ye button pakad kar bookmarks bar par kheench do (drag):{" "}
                    <a
                      ref={bmRef}
                      onClick={(e) => e.preventDefault()}
                      className="ml-1 inline-block cursor-grab rounded-full bg-accent px-3 py-1 font-bold text-black"
                    >
                      📌 OSHO Reels
                    </a>
                  </li>
                  <li>
                    instagram.com par jis page ke reels chahiye uski <b>profile</b> kholo (instagram.com/username), phir bar mein <b>📌 OSHO Reels</b> dabao.
                  </li>
                  <li>Saare reels apne aap ginkar ye tool khulega aur calendar ban jayega.</li>
                </ol>
              </div>
              <div>
                <p className="font-semibold text-foreground">Phone (Chrome Android)</p>
                <ol className="list-decimal pl-4">
                  <li>
                    <button
                      className="font-semibold text-accent underline"
                      onClick={() => {
                        void navigator.clipboard.writeText(bmCode).catch(() => {});
                        setCopied("bm");
                        setTimeout(() => setCopied(""), 2000);
                      }}
                    >
                      {copied === "bm" ? "Copied ✓" : "Ye code copy karo"}
                    </button>
                  </li>
                  <li>Chrome mein koi bhi page bookmark karo (⭐), phir us bookmark ko Edit karo: naam <b>oshoreels</b>, URL mein copy kiya code paste karke Save.</li>
                  <li>
                    Chrome mein instagram.com par page ki profile kholo → address bar mein <b>oshoreels</b> likho → neeche jo bookmark dikhe us par tap karo.
                  </li>
                </ol>
              </div>
              <p>
                Ye aapke apne logged-in Instagram par, aapke browser se, dheere-dheere (har page ke beech 1.2 sec) reels padhta hai — waise hi jaise aap scroll
                karte. Ek page par 1–2 baar hi chalao, baar-baar nahi.
              </p>
            </div>
          )}
        </div>
      )}
      <button onClick={() => setPasteOpen(!pasteOpen)} className="mt-2 text-xs font-semibold text-accent">
        {pasteOpen ? "▾" : "▸"} Ya reel links ki list paste karo (agar username wala ruk jaaye)
      </button>
      {pasteOpen && (
        <div className="mt-2">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={5}
            placeholder={"https://www.instagram.com/reel/AAAA/\nhttps://www.instagram.com/reel/BBBB/\n…"}
            className="w-full rounded-lg border border-line bg-black px-3 py-2 text-xs outline-none focus:border-accent"
          />
          <Button className="mt-2 w-full" disabled={!pasted.trim()} onClick={fromLinks}>
            Calendar mein daalo
          </Button>
          <p className="mt-1 text-[10px] text-muted">Jitne chaho utne links, ek line mein ek. Jis kram mein daaloge usi kram mein dates lagengi. Dobara paste karoge to naye links aage jud jaayenge.</p>
        </div>
      )}
      <div className="mt-2 space-y-2">
        {loading && <Progress value={loading.pct} label={loading.label} />}
        {error && <Notice kind="error">{error}</Notice>}
      </div>

      {cal && days.length > 0 && (
        <>
          <p className="mt-3 text-xs text-muted">
            <b className="text-foreground">{cal.username === "links" ? "Paste kiye links" : `@${cal.username}`}</b>
            {cal.fullName && cal.username !== "links" ? ` · ${cal.fullName}` : ""} · {cal.reels.length} reels · {days.length} din ka content
          </p>
          <button disabled={busy} onClick={unlinkPage} className="mt-1 text-[11px] font-semibold text-red-500 hover:underline disabled:opacity-40">
            Unlink page · naya page add karo
          </button>

          <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-muted">
            <label>
              Shuru ki date
              <input
                type="date"
                value={cal.start}
                onChange={(e) => e.target.value && update({ start: e.target.value })}
                className="mt-1 w-full rounded-md border border-line bg-black px-2 py-1.5 text-xs text-foreground"
              />
            </label>
            <label>
              Roz kitne videos
              <select
                value={cal.perDay}
                onChange={(e) => update({ perDay: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-line bg-black px-2 py-1.5 text-xs text-foreground"
              >
                {[1, 2, 3, 4, 5, 6, 8, 10, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    {n} / din
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kram (order)
              <select
                value={cal.order}
                onChange={(e) => update({ order: e.target.value as CalState["order"] })}
                className="mt-1 w-full rounded-md border border-line bg-black px-2 py-1.5 text-xs text-foreground"
              >
                <option value="old">Purane pehle</option>
                <option value="new">Naye pehle</option>
              </select>
            </label>
          </div>

          {/* date strip */}
          <div ref={stripRef} className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-2">
            {days.map((d) => {
              const l = dayLabel(d.date);
              const n = d.reels.filter((r) => done[r.code]?.ok).length;
              const all = n === d.reels.length;
              const active = d.date === day?.date;
              return (
                <button
                  key={d.date}
                  data-date={d.date}
                  onClick={() => setSelected(d.date)}
                  className={`flex w-16 shrink-0 flex-col items-center rounded-xl border px-1 py-2 transition ${
                    active ? "border-accent bg-accent/15" : all ? "border-emerald-800 bg-emerald-950/30" : "border-line hover:border-neutral-500"
                  }`}
                >
                  <span className="text-[10px] text-muted">{d.date === today ? "Aaj" : l.week}</span>
                  <span className="text-lg font-bold leading-tight">{l.day}</span>
                  <span className="text-[10px] text-muted">{l.month}</span>
                  <span className={`mt-1 text-[10px] font-semibold ${all ? "text-emerald-400" : "text-muted"}`}>
                    {all ? "✓" : `${n}/${d.reels.length}`}
                  </span>
                </button>
              );
            })}
          </div>

          {day && (
            <div className="mt-2 rounded-xl border border-line bg-black/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {dayLabel(day.date).day} {dayLabel(day.date).month} ke videos
                </p>
                <Button
                  className="px-3 py-1.5 text-xs"
                  disabled={busy || day.reels.every((r) => done[r.code]?.ok)}
                  onClick={() => startAutopilot(day.reels.filter((r) => !done[r.code]?.ok).map((r) => r.code))}
                >
                  ▶ Is din ke sab banao
                </Button>
              </div>
              <ul className="space-y-2">
                {day.reels.map((r) => {
                  const st = done[r.code];
                  const running = autopilot?.code === r.code;
                  const queued = autopilot?.queue.includes(r.code);
                  return (
                    <li key={r.code} className="rounded-lg border border-line p-2.5">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs">{r.caption || <span className="text-muted">(caption nahi)</span>}</p>
                          <p className="mt-1 text-[10px] text-muted">
                            {r.duration ? `${formatTime(r.duration)} · ` : ""}
                            {r.views ? `${r.views.toLocaleString("en-IN")} views · ` : ""}
                            <a href={reelUrl(r.code)} target="_blank" rel="noreferrer" className="underline">
                              Instagram par dekho
                            </a>
                          </p>
                        </div>
                        {running ? (
                          <span className="shrink-0 rounded-md bg-accent/20 px-2 py-1 text-[11px] font-semibold text-accent">Ban raha hai…</span>
                        ) : queued ? (
                          <span className="shrink-0 rounded-md border border-line px-2 py-1 text-[11px] text-muted">Line mein</span>
                        ) : st?.ok ? (
                          <span className="shrink-0 rounded-md bg-emerald-950/50 px-2 py-1 text-[11px] font-semibold text-emerald-400">✓ Bana</span>
                        ) : (
                          <Button className="shrink-0 px-3 py-1.5 text-xs" disabled={busy} onClick={() => startAutopilot([r.code])}>
                            {st && !st.ok ? "Dobara" : "▶ Video banao"}
                          </Button>
                        )}
                      </div>
                      {st && !st.ok && st.error && <p className="mt-1.5 text-[11px] text-red-400">Nahi bana: {st.error}</p>}
                      {st?.ok && st.captions && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(["instagram", "youtube", "facebook"] as const).map((p) => (
                            <button
                              key={p}
                              onClick={() => {
                                void navigator.clipboard.writeText(st.captions![p]).catch(() => {});
                                setCopied(`${r.code}${p}`);
                                setTimeout(() => setCopied(""), 1800);
                              }}
                              className="rounded-full border border-line px-2.5 py-1 text-[10px] hover:border-accent"
                            >
                              {copied === `${r.code}${p}` ? "Copied ✓" : `${{ instagram: "IG", youtube: "YT", facebook: "FB" }[p]} caption copy`}
                            </button>
                          ))}
                          <button onClick={() => unmarkDone(r.code)} className="px-1 text-[10px] text-muted underline">
                            phir se banao
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[10px] text-muted">
                Ek click mein: reel ka audio → MP3 → transcription → AI scenes → 3 videos (IG/YT/FB). Bane hue videos Media Tray mein milenge.
              </p>
            </div>
          )}
        </>
      )}
      {!cal && !loading && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Kisi bhi public page ka username daalo → uske saare reels date-wise calendar mein aa jayenge. Har din ke reel par ek click se poora naya video
          ban jayega. Sirf wahi content use karo jiske use ki aapko permission hai.
        </p>
      )}
    </Card>
  );
}
