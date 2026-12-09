"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { encodeSpeechMp3, formatTime, toWhisperInput } from "@/lib/audio";
import { generateSlotImages, imageCount, planSlots } from "@/lib/aiImages";
import { autopilotNext } from "@/lib/calendar";
import { applyDirectorJson, askDirector, buildDirectorPrompt } from "@/lib/director";
import { buildProject } from "@/lib/project";
import { planScenes } from "@/lib/planner";
import { ENV_FPS } from "@/lib/engine/render";
import { newId } from "@/lib/mediaStore";
import { saveProject } from "@/lib/projects";
import { useStudio } from "@/lib/store";
import { Capabilities, probeCapabilities, resetWorker, transcribe, transcribeCloud, WhisperModel } from "@/lib/transcribe";
import { CAMERAS, GESTURES, SCENE_INFO, SCENE_KINDS, Scene, Segment, TRANSITIONS } from "@/lib/types";
import AiDirector from "./AiDirector";
import { useLogo } from "./hooks";
import Preview from "./Preview";
import { Button, Card, Notice, Progress } from "./ui";

export default function StepScenes() {
  const { audio, segments, setSegments, scenes, setScenes, ai, setAi, settings, updateSettings, setStep, projectId, setProjectId } =
    useStudio();
  const [model, setModel] = useState<WhisperModel>("Xenova/whisper-small");
  const [caps, setCaps] = useState<Capabilities | null>(null);
  useEffect(() => {
    let alive = true;
    probeCapabilities().then((c) => {
      if (!alive) return;
      setCaps(c);
      // fastest option that keeps quality high
      setModel(c.cloud ? "cloud" : c.gpu && c.f16 ? "onnx-community/whisper-large-v3-turbo" : "Xenova/whisper-small");
    });
    return () => {
      alive = false;
    };
  }, []);
  const [language, setLanguage] = useState("hindi");
  const [busy, setBusy] = useState<null | { label: string; pct: number }>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [took, setTook] = useState("");
  const logo = useLogo(settings.logoSrc);
  const slots = useStudio((s) => s.slots);
  const [paintLabel, setPaintLabel] = useState("");
  const [paintBusy, setPaintBusy] = useState(false);

  async function makePaintings() {
    if (!audio) return;
    setPaintLabel("Shuru…");
    setPaintBusy(true);
    try {
      let prompts = ai.images;
      if (!prompts?.length) {
        try {
          const { text } = await askDirector(buildDirectorPrompt(scenes, segments, settings.username, imageCount(audio.duration)));
          prompts = applyDirectorJson(text, scenes).plan.images;
        } catch {}
      }
      const out = await generateSlotImages(planSlots(scenes, audio.duration, prompts), () => true, setPaintLabel);
      useStudio.getState().setSlots(out);
      setPaintLabel(`${out.filter((x) => x.img).length}/${out.length} paintings ready ✓`);
    } catch (e) {
      setPaintLabel(e instanceof Error ? e.message : String(e));
    } finally {
      setPaintBusy(false);
    }
  }

  const project = useMemo(
    () =>
      audio && scenes.length
        ? buildProject({
            scenes,
            segments,
            envelope: audio.envelope,
            contentEnd: audio.duration,
            endCard: false,
            hook: ai.hook ?? "",
            settings,
            logo,
            imageSlots: slots,
          })
        : null,
    [audio, scenes, segments, ai.hook, settings, logo, slots]
  );

  const autopilot = useStudio((s) => s.autopilot);
  const autoRan = useRef("");

  // One-click pipeline: transcribe → scenes → AI director → Step 3
  useEffect(() => {
    if (!autopilot || autopilot.stage !== "scenes" || !audio || !caps) return;
    const key = `${autopilot.code}:scenes`;
    if (autoRan.current === key) return;
    autoRan.current = key;
    const { patchAutopilot, setAutopilot } = useStudio.getState();
    const alive = () => useStudio.getState().autopilot?.code === autopilot.code;
    (async () => {
      const best: WhisperModel = caps.cloud ? "cloud" : caps.gpu && caps.f16 ? "onnx-community/whisper-large-v3-turbo" : "Xenova/whisper-small";
      setModel(best);
      patchAutopilot({ label: "Transcription ho raha hai…" });
      const segs = (await run(best)) ?? [];
      if (!alive()) return;
      let sc = planScenes(audio.duration, segs, audio.envelope, ENV_FPS);
      setScenes(sc);
      let plan = {};
      try {
        patchAutopilot({ label: "AI Director scenes, hook aur captions chun raha hai…" });
        const { text } = await askDirector(buildDirectorPrompt(sc, segs, useStudio.getState().settings.username, imageCount(audio.duration)));
        const r = applyDirectorJson(text, sc);
        sc = r.scenes;
        plan = r.plan;
      } catch {
        // AI is optional — the auto-planned scenes are used
      }
      if (!alive()) return;
      setScenes(sc);
      setAi(plan);
      // AI paintings for the scenes (free FLUX); failed ones fall back to the drawn scenes
      useStudio.getState().patchAutopilot({ stage: "images", label: "AI paintings shuru…" });
      const slots = await generateSlotImages(planSlots(sc, audio.duration, (plan as { images?: string[] }).images), alive, (label) =>
        useStudio.getState().patchAutopilot({ label })
      );
      if (!alive()) return;
      useStudio.getState().setSlots(slots);
      useStudio.getState().patchAutopilot({ stage: "render", label: "Render shuru…" });
      setStep(3);
    })().catch((e) => {
      if (alive()) {
        autopilotNext({ at: Date.now(), ok: false, error: e instanceof Error ? e.message : String(e) });
        if (!useStudio.getState().autopilot) setAutopilot(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autopilot, audio, caps]);

  if (!audio) return <Notice>Pehle Step 1 mein audio load karo.</Notice>;

  const regenerate = (segs = segments) => setScenes(planScenes(audio.duration, segs, audio.envelope, ENV_FPS));

  async function run(useModel: WhisperModel = model): Promise<Segment[] | null> {
    if (!audio) return null;
    const model = useModel;
    setError(null);
    setBusy({ label: "Audio taiyaar ho raha hai…", pct: 2 });
    const t0 = performance.now();
    try {
      let segs;
      if (model === "cloud") {
        setBusy({ label: "Cloud AI (Whisper large-v3) ko bhej rahe hain…", pct: 20 });
        const mp3 = await encodeSpeechMp3(audio.buffer);
        setBusy({ label: "Cloud AI sun raha hai… (kuch second)", pct: 55 });
        segs = await transcribeCloud(mp3, audio.duration, language);
      } else {
        const samples = await toWhisperInput(audio.buffer);
        segs = await transcribe(samples, audio.duration, model, language, (p) => {
          if (p.stage === "download")
            setBusy({ label: `AI model download (sirf pehli baar, phir cache)… ${Math.round(p.percent || 0)}%`, pct: (p.percent || 0) * 0.5 });
          else
            setBusy({
              label: p.device === "webgpu" ? "GPU par sun raha hai… (tez)" : "CPU par sun raha hai… (thoda time lagega)",
              pct: 60,
            });
        });
      }
      setTook(`${segs.length} lines · ${Math.round((performance.now() - t0) / 1000)} sec mein`);
      setSegments(segs);
      regenerate(segs);
      return segs;
    } catch (e) {
      resetWorker();
      setError((e instanceof Error ? e.message : String(e)) + " — Internet check karo ya 'Bina transcription ke scenes banao' use karo.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  function save() {
    if (!audio) return;
    const id = projectId ?? newId();
    const name = (ai.hook || segments[0]?.text || audio.name).slice(0, 60);
    try {
      saveProject({ id, name, savedAt: Date.now(), mediaId: audio.mediaId, audioName: audio.name, segments, scenes, ai });
      setProjectId(id);
      setSaved("Project save ho gaya ✓ (Step 1 → Saved projects se khol sakte ho)");
    } catch (e) {
      setSaved(e instanceof Error ? e.message : String(e));
    }
  }

  const updateScene = (id: string, patch: Partial<Scene>) => setScenes(scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const sel = "rounded-md border border-line bg-black px-2 py-1.5 text-xs";

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <div className="min-w-0 space-y-5">
        <Card title="Step 2a · Transcription (free, browser mein)">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-muted">
              Model
              <select value={model} onChange={(e) => setModel(e.target.value as WhisperModel)} className={`mt-1 w-full py-2.5 text-sm ${sel}`}>
                <option value="cloud" disabled={!caps?.cloud}>
                  ⚡ Cloud Best — large-v3, ~5 sec {caps && !caps.cloud ? "(GROQ_API_KEY set nahi)" : ""}
                </option>
                <option value="onnx-community/whisper-large-v3-turbo" disabled={!!caps && !(caps.gpu && caps.f16)}>
                  🚀 GPU Best — large-v3-turbo (~800 MB ek baar) {caps && !(caps.gpu && caps.f16) ? "(GPU nahi mila)" : ""}
                </option>
                <option value="Xenova/whisper-small">Balanced — small (CPU, sab cores)</option>
                <option value="Xenova/whisper-base">Fast — base (CPU, kam accurate)</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Language
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className={`mt-1 w-full py-2.5 text-sm ${sel}`}>
                <option value="hindi">Hindi</option>
                <option value="english">English</option>
                <option value="auto">Auto detect</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={!!busy} onClick={() => void run()}>
              {segments.length ? "Dobara transcribe karo" : "Transcribe + scenes banao"}
            </Button>
            <Button
              variant="ghost"
              disabled={!!busy}
              onClick={() => {
                setSegments([]);
                regenerate([]);
              }}
            >
              Bina transcription ke scenes banao
            </Button>
          </div>
          <div className="mt-3 space-y-2">
            {busy && <Progress value={busy.pct} label={busy.label} />}
            {error && <Notice kind="error">{error}</Notice>}
            {!busy && took && <p className="text-[11px] text-muted">Transcription ho gaya: {took}</p>}
            {caps && !caps.cloud && !caps.gpu && (
              <p className="text-[11px] leading-relaxed text-muted">
                Tip: is device par GPU nahi mila, isliye CPU par time lagega. Sabse tez ke liye Netlify mein free GROQ_API_KEY daalo (docs mein steps hain).
              </p>
            )}
          </div>
        </Card>

        {segments.length > 0 && (
          <Card
            title={`Subtitles (${segments.length}) — galat shabd yahan theek karo`}
            right={
              <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => regenerate()}>
                Scenes refresh
              </Button>
            }
          >
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {segments.map((s, i) => (
                <div key={i} className="flex gap-2">
                  <span className="w-12 shrink-0 pt-2 text-[11px] tabular-nums text-muted">{formatTime(s.start)}</span>
                  <textarea
                    value={s.text}
                    rows={1}
                    onChange={(e) => setSegments(segments.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                    className="min-h-9 flex-1 resize-y rounded-md border border-line bg-black px-2 py-1.5 text-sm outline-none focus:border-accent"
                  />
                </div>
              ))}
            </div>
          </Card>
        )}

        {scenes.length > 0 && <AiDirector scenes={scenes} segments={segments} username={settings.username} onApply={(sc, plan) => {
          setScenes(sc);
          setAi({ ...ai, ...plan });
        }} />}

        {scenes.length > 0 && (
          <Card
            title="🎨 AI painting scenes"
            right={
              <Button variant="ghost" onClick={() => void makePaintings()} disabled={paintBusy}>
                {slots.some((x) => x.img) ? "Dobara banao" : "Paintings banao"}
              </Button>
            }
          >
            <p className="text-xs text-muted">
              Har ~10 sec ke liye ek AI painting (free FLUX model), uspar halka zoom/pan. Free server 1 image / 45 sec deta hai, isliye 3–5 min lagte hain.
            </p>
            {paintLabel && <p className="mt-2 text-xs text-accent">{paintLabel}</p>}
            {slots.some((x) => x.img) && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {slots.map((x, i) => (
                  <SlotThumb key={i} img={x.img} title={x.prompt} />
                ))}
              </div>
            )}
          </Card>
        )}

        {scenes.length > 0 && (
          <Card title="Hook line (pehle 2 sec, bada text)">
            <input
              value={ai.hook ?? ""}
              onChange={(e) => setAi({ ...ai, hook: e.target.value })}
              placeholder="Jaise: Ye ek baat aapki zindagi badal degi…"
              className="w-full rounded-lg border border-line bg-black px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
            <p className="mt-1.5 text-[11px] text-muted">Khali chhodo to hook nahi dikhega. AI Director bhi ye bhar deta hai.</p>
          </Card>
        )}

        {scenes.length > 0 && (
          <Card
            title={`Step 2b · Scenes (${scenes.length}) — har 3–5 sec mein naya shot`}
            right={
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={settings.captions}
                  onChange={(e) => updateSettings({ captions: e.target.checked })}
                  className="accent-[#f2c14e]"
                />
                Subtitles
              </label>
            }
          >
            <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
              {scenes.map((s, i) => (
                <div key={s.id} className="rounded-lg border border-line bg-black p-2.5">
                  <div className="mb-2 text-[11px] text-muted">
                    #{i + 1} · {formatTime(s.start)}–{formatTime(s.end)}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <select value={s.kind} onChange={(e) => updateScene(s.id, { kind: e.target.value as Scene["kind"] })} className={`col-span-2 sm:col-span-1 ${sel}`}>
                      {SCENE_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {SCENE_INFO[k].label}
                        </option>
                      ))}
                    </select>
                    <select value={s.gesture} onChange={(e) => updateScene(s.id, { gesture: e.target.value as Scene["gesture"] })} className={sel}>
                      {GESTURES.map((k) => (
                        <option key={k} value={k}>
                          Haath: {k}
                        </option>
                      ))}
                    </select>
                    <select value={s.camera} onChange={(e) => updateScene(s.id, { camera: e.target.value as Scene["camera"] })} className={sel}>
                      {CAMERAS.map((k) => (
                        <option key={k} value={k}>
                          Camera: {k}
                        </option>
                      ))}
                    </select>
                    <select value={s.transition} onChange={(e) => updateScene(s.id, { transition: e.target.value as Scene["transition"] })} className={sel}>
                      {TRANSITIONS.map((k) => (
                        <option key={k} value={k}>
                          Cut: {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  {s.text && <p className="mt-2 line-clamp-2 text-xs text-neutral-400">{s.text}</p>}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      <div className="xl:sticky xl:top-[132px] xl:self-start">
        <Card title="Live preview">
          {project ? (
            <>
              <Preview project={project} audioBlob={audio.blob} />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="ghost" onClick={save}>
                  Project save
                </Button>
                <Button onClick={() => setStep(3)}>Next: Render →</Button>
              </div>
              {saved && <p className="mt-2 text-center text-[11px] text-muted">{saved}</p>}
            </>
          ) : (
            <p className="py-10 text-center text-sm text-muted">Scenes banne ke baad preview yahan chalega.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function SlotThumb({ img, title }: { img: ImageBitmap | null; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  }, [img]);
  return img ? (
    <canvas ref={ref} width={72} height={128} title={title} className="h-32 w-[72px] shrink-0 rounded-md border border-line" />
  ) : (
    <div title={title} className="grid h-32 w-[72px] shrink-0 place-items-center rounded-md border border-dashed border-line text-[10px] text-muted">
      drawing
    </div>
  );
}
