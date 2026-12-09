"use client";

import { useEffect, useState } from "react";
import { Button, Card, Notice, Progress } from "./ui";

/**
 * Paste a reel link → our server finds the reel's audio → streamed into the browser →
 * converted to MP3 → Media Tray. No external site, no ads, no MP4 saved on the device.
 */
type EngineId = "auto" | "instagram" | "cobalt" | "public";

const ENGINES: { id: EngineId; name: string; note: string }[] = [
  { id: "auto", name: "Auto (best available)", note: "Jo engine chal raha hai wo apne aap" },
  { id: "instagram", name: "Instagram (login session)", note: "Sabse reliable — Netlify mein IG_SESSIONID chahiye" },
  { id: "cobalt", name: "Cobalt (open-source)", note: "Apna Cobalt server — COBALT_API_URL chahiye" },
  { id: "public", name: "Instagram public (bina login)", note: "Free, par Instagram aksar block karta hai" },
];

const KEY_HIDDEN = "ore.hiddenEngines";
const KEY_LAST = "ore.lastEngine";

export default function LinkToMp3({ onAudio, busyOutside }: { onAudio: (blob: Blob, name: string) => Promise<void>; busyOutside: boolean }) {
  const [link, setLink] = useState("");
  const [engine, setEngine] = useState<EngineId>("auto");
  const [hidden, setHidden] = useState<EngineId[]>([]);
  const [status, setStatus] = useState<Record<string, boolean> | null>(null);
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState<null | { label: string; pct: number }>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setHidden(JSON.parse(localStorage.getItem(KEY_HIDDEN) || "[]"));
      const last = localStorage.getItem(KEY_LAST) as EngineId | null;
      if (last) setEngine(last);
    } catch {}
    fetch("/api/extract")
      .then((r) => r.json())
      .then((j) => setStatus(j.engines ?? null))
      .catch(() => setStatus(null));
  }, []);

  const visible = ENGINES.filter((e) => e.id === "auto" || !hidden.includes(e.id));
  const current = visible.find((e) => e.id === engine) ?? visible[0];
  const ready = (id: EngineId) => id === "auto" || id === "public" || !!status?.[id];

  function persistHidden(next: EngineId[]) {
    setHidden(next);
    try {
      localStorage.setItem(KEY_HIDDEN, JSON.stringify(next));
    } catch {}
  }

  async function go() {
    setError("");
    const url = link.trim();
    if (!/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\//i.test(url)) {
      setError("Instagram reel ka link daalo, jaise https://www.instagram.com/reel/XXXX/");
      return;
    }
    try {
      localStorage.setItem(KEY_LAST, current.id);
    } catch {}
    try {
      setBusy({ label: "Reel dhoond rahe hain…", pct: 8 });
      const r = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, engine: current.id }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.mediaUrl) throw new Error(j.error || `Server error ${r.status}`);

      setBusy({ label: j.kind === "audio" ? "Sirf audio aa raha hai…" : "Audio stream aa raha hai…", pct: 20 });
      const media = await fetch(`/api/media?u=${encodeURIComponent(j.mediaUrl)}`);
      if (!media.ok || !media.body) throw new Error(`Media nahi aaya (${media.status}). Dobara try karo.`);
      const total = Number(media.headers.get("content-length")) || 0;
      const reader = media.body.getReader();
      const parts: BlobPart[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        setBusy({ label: `Audio aa raha hai… ${(got / 1048576).toFixed(1)} MB`, pct: 20 + (total ? (got / total) * 40 : 20) });
      }
      const blob = new Blob(parts, { type: media.headers.get("content-type") || "application/octet-stream" });
      const code = url.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/)?.[1] || "reel";
      setBusy(null);
      await onAudio(blob, `reel-${code}.mp3`);
      setLink("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const disabled = !!busy || busyOutside;

  return (
    <Card title="Step 1 · Reel link paste karo → MP3">
      <div className="grid gap-2 sm:grid-cols-[210px_1fr]">
        <select
          value={current.id}
          onChange={(e) => setEngine(e.target.value as EngineId)}
          className="rounded-lg border border-line bg-black px-3 py-3 text-sm"
          disabled={disabled}
        >
          {visible.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {status && !ready(e.id) ? " (setup nahi)" : ""}
            </option>
          ))}
        </select>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !disabled && link.trim() && go()}
          placeholder="https://www.instagram.com/reel/…"
          className="rounded-lg border border-line bg-black px-3 py-3 text-sm outline-none focus:border-accent"
          disabled={disabled}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-muted">{current.note}</p>
      <Button className="mt-3 w-full" disabled={disabled || !link.trim()} onClick={go}>
        MP3 banao
      </Button>
      <button onClick={() => setManage(!manage)} className="mt-2 text-xs font-semibold text-red-500 hover:text-red-400">
        Website band hai? / not working?
      </button>
      {manage && (
        <div className="mt-2 rounded-lg border border-red-900/60 bg-red-950/20 p-2">
          <p className="mb-2 text-[11px] text-muted">Jo engine kaam nahi kar raha uspe ✕ dabao — wo dropdown se hat jaayega (agli baar bhi nahi aayega).</p>
          <ul className="flex flex-wrap gap-1.5">
            {visible
              .filter((e) => e.id !== "auto")
              .map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => {
                      persistHidden([...hidden, e.id]);
                      if (engine === e.id) setEngine("auto");
                    }}
                    className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:border-red-500 hover:text-red-400"
                  >
                    {e.name} <span className="text-red-500">✕</span>
                  </button>
                </li>
              ))}
          </ul>
          {hidden.length > 0 && (
            <button onClick={() => persistHidden([])} className="mt-2 text-[11px] text-muted underline">
              Hataye hue wapas lao ({hidden.length})
            </button>
          )}
        </div>
      )}
      <div className="mt-3 space-y-2">
        {busy && <Progress value={busy.pct} label={busy.label} />}
        {error && <Notice kind="error">{error}</Notice>}
      </div>
      {status && !status.instagram && !status.cobalt && (
        <p className="mt-2 text-[11px] leading-relaxed text-amber-400/90">
          Note: Instagram ab bina login ke reel nahi deta. Link wala feature pakka chalane ke liye Netlify mein ek spare account ka IG_SESSIONID daalo
          (steps: docs/PROJECT_GUIDE.md). Tab tak neeche se file upload karo.
        </p>
      )}
    </Card>
  );
}
