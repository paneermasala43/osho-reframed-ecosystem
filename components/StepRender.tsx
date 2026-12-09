"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatBytes, formatTime } from "@/lib/audio";
import { cleanUsername, loadImage } from "@/lib/branding";
import { autopilotNext } from "@/lib/calendar";
import { addResult, afterDownload } from "@/lib/results";
import { charCount, generatePosts, POST_LIMITS } from "@/lib/captions";
import { fallbackCaptions } from "@/lib/director";
import { ENV_FPS } from "@/lib/engine/render";
import { exportMp4, renderCover } from "@/lib/exporter";
import { ensureCaptionFont } from "@/lib/fonts";
import { downloadBlob, saveMedia } from "@/lib/mediaStore";
import { DEFAULT_LIMITS, findCutPoint, PLATFORMS } from "@/lib/platforms";
import { buildProject } from "@/lib/project";
import { buildSoundtrack } from "@/lib/soundtrack";
import { RenderOutput, useStudio } from "@/lib/store";
import type { PlatformId } from "@/lib/types";
import { useLogo } from "./hooks";
import WatermarkCard from "./WatermarkCard";
import { Button, Card, Notice, Progress } from "./ui";

type Output = RenderOutput;

const FILE_TAG: Record<PlatformId, string> = { instagram: "IG-Reel", youtube: "YT-Shorts", facebook: "FB-Reel" };

export default function StepRender() {
  const { audio, scenes, segments, ai, setAi, settings, updateSettings, refreshMedia, outputs, setOutputs, setRendering } = useStudio();
  const [postsBusy, setPostsBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<PlatformId | null>(null);
  const [downloaded, setDownloaded] = useState<Partial<Record<PlatformId, boolean>>>({});
  const logo = useLogo(settings.logoSrc);
  const [selected, setSelected] = useState<Record<PlatformId, boolean>>({ instagram: true, youtube: true, facebook: true });
  const [limits, setLimits] = useState({ youtube: DEFAULT_LIMITS.youtube!, facebook: DEFAULT_LIMITS.facebook! });
  const userInput = settings.username;
  const [busy, setBusy] = useState<null | { label: string; pct: number; eta: number }>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const savedRef = useRef<Partial<Record<PlatformId, { mediaId: string; length: number; stored: boolean }>>>({});

  const cuts = useMemo(() => {
    if (!audio) return null;
    const c = (t: number | null) => findCutPoint(segments, audio.envelope, ENV_FPS, audio.duration, t);
    return {
      instagram: c(null),
      youtube: c(limits.youtube),
      facebook: c(limits.facebook),
    } as Record<PlatformId, number>;
  }, [audio, segments, limits]);

  const meta = useMemo(() => {
    const fb = fallbackCaptions(segments, settings.username);
    return {
      hook: ai.hook ?? "",
      captions: { ...fb.captions, ...(ai.captions ?? {}) },
      hashtags: ai.hashtags?.length ? ai.hashtags : fb.hashtags,
    };
  }, [ai, segments, settings.username]);

  const autopilot = useStudio((s) => s.autopilot);
  const autoRan = useRef("");
  useEffect(() => {
    if (!autopilot || autopilot.stage !== "render" || !audio || !scenes.length || !cuts || busy) return;
    const key = `${autopilot.code}:render`;
    if (autoRan.current === key) return;
    autoRan.current = key;
    const code = autopilot.code;
    void (async () => {
      useStudio.getState().patchAutopilot({ label: "3 videos render ho rahe hain…" });
      const err = await renderAll();
      if (useStudio.getState().autopilot?.code !== code) return; // stopped
      if (err) {
        autopilotNext({ at: Date.now(), ok: false, error: err });
        return;
      }
      useStudio.getState().patchAutopilot({ label: "Captions likhe ja rahe hain…" });
      const posts = await ensurePosts();
      if (useStudio.getState().autopilot?.code !== code) return;
      const saved = savedRef.current;
      const ids = (Object.keys(saved) as PlatformId[]).filter((k) => saved[k]);
      addResult({
        code,
        at: Date.now(),
        audioId: useStudio.getState().audio?.mediaId,
        videos: ids.map((k) => ({ id: k, mediaId: saved[k]!.mediaId, length: saved[k]!.length })),
        captions: posts,
        downloaded: Object.fromEntries(ids.filter((k) => !saved[k]!.stored).map((k) => [k, true])),
      });
      autopilotNext({ at: Date.now(), ok: true, captions: posts });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autopilot, audio, scenes, cuts, busy]);

  // captions for the finished videos, written from this video's transcript
  useEffect(() => {
    if (outputs.length && !ai.posts && !postsBusy && !useStudio.getState().autopilot) void ensurePosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputs.length, ai.posts]);

  if (!audio || !scenes.length || !cuts) return <Notice>Pehle Step 2 mein scenes banao.</Notice>;

  async function ensurePosts(force = false) {
    const cur = useStudio.getState().ai;
    if (cur.posts && !force) return cur.posts;
    setPostsBusy(true);
    try {
      const { posts } = await generatePosts(segments, cur.hook ?? "", settings.username, {
        instagram: meta.captions.instagram ?? "",
        youtube: meta.captions.youtube_title ?? "",
        facebook: meta.captions.facebook ?? "",
        hashtags: meta.hashtags,
      });
      setAi({ ...useStudio.getState().ai, posts });
      return posts;
    } finally {
      setPostsBusy(false);
    }
  }

  /** Renders the selected platforms; returns an error message, or null on success. */
  async function renderAll(): Promise<string | null> {
    if (!audio || !cuts) return "no audio";
    const username = cleanUsername(userInput);
    const s = { ...settings, username };
    setError(null);
    setOutputs([]);
    savedRef.current = {};
    setDownloaded({});
    setRendering(true);
    const ac = new AbortController();
    abortRef.current = ac;
    const list = PLATFORMS.filter((p) => selected[p.id]);
    // identical cuts (e.g. a short audio) are rendered once and reused
    const cache = new Map<string, { video: Blob; cover: Blob; length: number }>();
    try {
      await ensureCaptionFont();
      // the logo may still be loading when the one-click pipeline starts the render
      const logoImg = logo ?? (await loadImage(useStudio.getState().settings.logoSrc).catch(() => loadImage("/brand/dp.png").catch(() => null)));
      const done: Output[] = [];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const contentEnd = cuts[p.id];
        const trimmed = contentEnd < audio.duration - 0.5;
        const key = contentEnd.toFixed(2);
        let entry = cache.get(key);
        if (!entry) {
          const project = buildProject({
            scenes,
            segments,
            envelope: audio.envelope,
            contentEnd,
            endCard: true,
            hook: meta.hook,
            settings: s,
            logo: logoImg,
          });
          const label = `${k + 1}/${list.length} · ${p.label} (${formatTime(project.duration)}${trimmed ? ", smart trim" : ""})`;
          setBusy({ label: `${label} — audio mix…`, pct: (k / list.length) * 100, eta: 0 });
          const sound = await buildSoundtrack(audio.buffer, {
            contentEnd,
            duration: project.duration,
            music: s.music,
            musicVolume: s.musicVolume,
            envelope: audio.envelope,
            envFps: ENV_FPS,
          });
          const video = await exportMp4(project, sound, {
            width: 1080,
            fps: 30,
            signal: ac.signal,
            onProgress: (pp, eta) => {
              setBusy({ label, pct: ((k + pp) / list.length) * 100, eta });
              useStudio.getState().patchAutopilot({ label: `${label} · ${Math.round(((k + pp) / list.length) * 100)}%` });
            },
          });
          const cover = await renderCover(project, meta.hook || meta.captions.youtube_title || "");
          entry = { video, cover, length: project.duration };
          cache.set(key, entry);
        }
        const name = `${FILE_TAG[p.id]}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
        const sv = await saveMedia(entry.video, `${name}.mp4`, "video", entry.length).catch(() => null);
        if (sv) savedRef.current[p.id] = { mediaId: sv.item.id, length: entry.length, stored: sv.stored };
        done.push({
          id: p.id,
          video: entry.video,
          url: URL.createObjectURL(entry.video),
          cover: entry.cover,
          coverUrl: URL.createObjectURL(entry.cover),
          length: entry.length,
        });
        setOutputs([...done]);
      }
      await refreshMedia();
      return null;
    } catch (e) {
      const msg = e instanceof DOMException && e.name === "AbortError" ? "Render cancel ho gaya." : e instanceof Error ? e.message : String(e);
      setError(msg);
      return msg;
    } finally {
      setBusy(null);
      setRendering(false);
      abortRef.current = null;
    }
  }

  function captionFor(id: PlatformId) {
    if (ai.posts?.[id]) return ai.posts[id];
    const tags = meta.hashtags.slice(0, 5).join(" ");
    if (id === "youtube") return `${meta.captions.youtube_title}`.slice(0, 100);
    if (id === "facebook") return `${meta.captions.facebook}\n\n${tags}`;
    return `${meta.captions.instagram}\n\n${tags}`;
  }


  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <WatermarkCard />
      <Card title="Step 3a · Video options">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.showWatermark} onChange={(e) => updateSettings({ showWatermark: e.target.checked })} />
            Watermark dikhao (top-left)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.captions} onChange={(e) => updateSettings({ captions: e.target.checked })} />
            Subtitles
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.progressBar} onChange={(e) => updateSettings({ progressBar: e.target.checked })} />
            Upar patli progress bar
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.music} onChange={(e) => updateSettings({ music: e.target.checked })} />
            Background music (tanpura drone, copyright-free)
          </label>
          {settings.music && (
            <label className="flex items-center gap-2">
              Volume
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      </Card>

      <Card title="Step 3b · 3 platforms — ek click, 3 videos (1080×1920, 30fps)">
        <div className="grid gap-3 md:grid-cols-3">
          {PLATFORMS.map((p) => {
            const end = cuts[p.id];
            const trimmed = end < audio.duration - 0.5;
            return (
              <div key={p.id} className={`rounded-xl border p-3 ${selected[p.id] ? "border-accent/60 bg-accent/5" : "border-line"}`}>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={selected[p.id]} onChange={(e) => setSelected({ ...selected, [p.id]: e.target.checked })} />
                  {p.label}
                </label>
                <p className="mt-1 text-[11px] text-muted">{p.note}</p>
                {p.id !== "instagram" && (
                  <label className="mt-3 block text-[11px] text-muted">
                    Max length: <b className="text-foreground">{limits[p.id]} s</b>
                    <input
                      type="range"
                      min={p.id === "youtube" ? 30 : 20}
                      max={p.id === "youtube" ? 175 : 87}
                      step={5}
                      value={limits[p.id]}
                      onChange={(e) => setLimits({ ...limits, [p.id]: Number(e.target.value) })}
                      className="w-full"
                    />
                  </label>
                )}
                <p className="mt-2 text-xs">
                  Video: <b>{formatTime(end + 2.5)}</b>
                  <span className="text-muted">{trimmed ? " · baat poori hone par khatam + follow card" : " · poori audio + follow card"}</span>
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Trim hamesha kisi vaakya ke khatam hone par hota hai (beech mein kabhi nahi), phir smooth fade aur &quot;@{cleanUsername(userInput) || "username"}&quot; follow card.
          Render ke dauran ye tab khula rakho. Laptop/PC par Chrome ya Edge best hai.
        </p>
        <div className="mt-4 flex gap-2">
          <Button className="flex-1" disabled={!!busy || !PLATFORMS.some((p) => selected[p.id])} onClick={() => void renderAll()}>
            {busy ? "Render ho raha hai…" : "Render karo"}
          </Button>
          {busy && (
            <Button variant="danger" onClick={() => abortRef.current?.abort()}>
              Cancel
            </Button>
          )}
        </div>
        <div className="mt-3 space-y-2">
          {busy && <Progress value={busy.pct} label={`${busy.label}${busy.eta ? ` · ~${formatTime(busy.eta)} baaki` : ""}`} />}
          {error && <Notice kind="error">{error}</Notice>}
        </div>
      </Card>

      {outputs.length > 0 && (
        <div className="flex items-center justify-end gap-3 text-xs">
          {postsBusy && <span className="text-muted">Captions likhe ja rahe hain…</span>}
          <button disabled={postsBusy} onClick={() => void ensurePosts(true)} className="font-semibold text-accent disabled:opacity-50">
            ↻ Captions dobara likho
          </button>
        </div>
      )}
      {outputs.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          {outputs.map((o) => {
            const p = PLATFORMS.find((x) => x.id === o.id)!;
            const base = `${FILE_TAG[o.id]}-${cleanUsername(userInput) || "video"}`;
            return (
              <Card key={o.id} title={p.label} right={<span className="text-[11px] text-muted">{formatTime(o.length)} · {formatBytes(o.video.size)}</span>}>
                <video src={o.url} controls playsInline className="aspect-[9/16] w-full rounded-lg bg-black" />
                <Button
                  className="mt-3 w-full"
                  onClick={() => {
                    downloadBlob(o.video, `${base}.mp4`);
                    // downloaded → remove this video's copy from the tool (the player keeps working)
                    const id = savedRef.current[o.id]?.mediaId;
                    if (id) setTimeout(() => void afterDownload(id).then(refreshMedia), 1500);
                    setDownloaded((d) => ({ ...d, [o.id]: true }));
                  }}
                >
                  {downloaded[o.id] ? "✓ Downloaded · dobara" : `⬇ Download ${p.label}`}
                </Button>
                <Button variant="ghost" className="mt-2 w-full text-xs" onClick={() => downloadBlob(o.cover, `${base}-cover.png`)}>
                  Cover / thumbnail PNG
                </Button>
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold">Caption + hashtags</span>
                    <span className={charCount(captionFor(o.id)) > POST_LIMITS[o.id] ? "text-red-400" : "text-muted"}>
                      {charCount(captionFor(o.id))}/{POST_LIMITS[o.id] === 600 ? "∞" : POST_LIMITS[o.id]}
                    </span>
                  </div>
                  <div className="relative">
                    <textarea
                      value={postsBusy && !ai.posts ? "Is video ke hisaab se caption likha ja raha hai…" : captionFor(o.id)}
                      onChange={(e) =>
                        setAi({
                          ...ai,
                          posts: { instagram: captionFor("instagram"), youtube: captionFor("youtube"), facebook: captionFor("facebook"), [o.id]: e.target.value },
                        })
                      }
                      rows={o.id === "youtube" ? 3 : 7}
                      className="w-full resize-y rounded-md border border-line bg-black p-2 pr-10 text-xs leading-relaxed outline-none focus:border-accent"
                    />
                    <button
                      title="Copy"
                      aria-label="Caption copy karo"
                      onClick={() => {
                        void navigator.clipboard.writeText(captionFor(o.id)).catch(() => {});
                        setCopiedId(o.id);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className={`absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-md border ${
                        copiedId === o.id ? "border-emerald-600 bg-emerald-950 text-emerald-400" : "border-line bg-[#15110b] text-accent hover:border-accent"
                      }`}
                    >
                      {copiedId === o.id ? (
                        <span className="text-sm">✓</span>
                      ) : (
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="9" y="9" width="12" height="12" rx="2" />
                          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                        </svg>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-muted">
                    {o.id === "youtube"
                      ? "YouTube Shorts title: max 100 characters, hashtags samet."
                      : o.id === "instagram"
                        ? "Instagram: max 2200 characters, 5 hashtags (Instagram 3–5 recommend karta hai)."
                        : "Facebook Reels: chhota caption best chalta hai."}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
