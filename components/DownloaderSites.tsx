"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "./ui";

/**
 * Helper for getting the MP3 of a reel from popular third-party downloader sites.
 * These sites have no public API (and block servers), so the tool copies your
 * link and opens the chosen site in a new tab; you download the MP3 there and
 * drop it in the upload box. Sites that stop working can be removed from the list.
 */
const SITES: { id: string; name: string; url: string }[] = [
  { id: "fastvideosave", name: "FastVideoSave", url: "https://fastvideosave.net/" },
  { id: "snapinsta", name: "SnapInsta", url: "https://snapinsta.app/" },
  { id: "saveinsta", name: "SaveInsta", url: "https://saveinsta.app/" },
  { id: "sssinstagram", name: "SSSInstagram", url: "https://sssinstagram.com/" },
  { id: "fastdl", name: "FastDL", url: "https://fastdl.app/" },
  { id: "igram", name: "iGram", url: "https://igram.world/" },
  { id: "inflact", name: "Inflact", url: "https://inflact.com/downloader/instagram/" },
  { id: "indown", name: "Indown", url: "https://indown.io/" },
  { id: "snapsave", name: "SnapSave", url: "https://snapsave.app/" },
  { id: "savefrom", name: "SaveFrom", url: "https://en.savefrom.net/" },
];

const KEY_REMOVED = "ore.removedSites";
const KEY_LAST = "ore.lastSite";

function readRemoved(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY_REMOVED) || "[]");
  } catch {
    return [];
  }
}

export default function DownloaderSites() {
  const [removed, setRemoved] = useState<string[]>([]);
  const [site, setSite] = useState(SITES[0].id);
  const [link, setLink] = useState("");
  const [manage, setManage] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    const r = readRemoved();
    setRemoved(r);
    let last = "";
    try {
      last = localStorage.getItem(KEY_LAST) || "";
    } catch {}
    const avail = SITES.filter((s) => !r.includes(s.id));
    setSite(avail.find((s) => s.id === last)?.id ?? avail[0]?.id ?? "");
  }, []);

  const available = SITES.filter((s) => !removed.includes(s.id));
  const current = available.find((s) => s.id === site) ?? available[0];

  function persist(next: string[]) {
    setRemoved(next);
    try {
      localStorage.setItem(KEY_REMOVED, JSON.stringify(next));
    } catch {}
  }

  async function go() {
    if (!current) return;
    try {
      localStorage.setItem(KEY_LAST, current.id);
    } catch {}
    let copied = false;
    if (link.trim()) {
      try {
        await navigator.clipboard.writeText(link.trim());
        copied = true;
      } catch {}
    }
    window.open(current.url, "_blank", "noopener,noreferrer");
    setNote(
      `${current.name} naye tab mein khula. ${copied ? "Aapka link copy ho chuka hai — wahan paste karo (Ctrl+V), " : "Wahan apna reel link paste karo, "}MP3/Audio download karo, phir wo file upar wale box mein drop karo.`
    );
  }

  return (
    <Card title="MP3 chahiye? Downloader site se lo">
      <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
        <select
          value={current?.id ?? ""}
          onChange={(e) => setSite(e.target.value)}
          className="rounded-lg border border-line bg-black px-3 py-2.5 text-sm"
          disabled={!available.length}
        >
          {available.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {!available.length && <option>Koi site nahi bachi</option>}
        </select>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="Reel ka link paste karo (https://www.instagram.com/reel/…)"
          className="rounded-lg border border-line bg-black px-3 py-2.5 text-sm outline-none focus:border-accent"
        />
      </div>
      <Button className="mt-2 w-full" disabled={!current} onClick={go}>
        {current ? `${current.name} kholo + link copy karo` : "Pehle list reset karo"}
      </Button>
      <button onClick={() => setManage(!manage)} className="mt-2 text-xs font-semibold text-red-500 hover:text-red-400">
        Website band hai? / not working?
      </button>
      {manage && (
        <div className="mt-2 rounded-lg border border-red-900/60 bg-red-950/20 p-2">
          <p className="mb-2 text-[11px] text-muted">Jo site kaam nahi kar rahi uspe ✕ dabao — wo dropdown se hat jaayegi (agli baar bhi nahi aayegi).</p>
          <ul className="flex flex-wrap gap-1.5">
            {available.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => persist([...removed, s.id])}
                  className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:border-red-500 hover:text-red-400"
                >
                  {s.name} <span className="text-red-500">✕</span>
                </button>
              </li>
            ))}
          </ul>
          {removed.length > 0 && (
            <button onClick={() => persist([])} className="mt-2 text-[11px] text-muted underline">
              Hatayi hui sites wapas lao ({removed.length})
            </button>
          )}
        </div>
      )}
      {note && <p className="mt-2 text-[11px] leading-relaxed text-accent">{note}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        Ye third-party sites hain — inka koi official API nahi hota, isliye tool khud inse file nahi kheench sakta. Sirf wahi content download karo jiska aapko haq hai.
      </p>
    </Card>
  );
}
