"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/audio";
import { ingestAudio } from "@/lib/linkAudio";
import { useStudio } from "@/lib/store";
import ContentCalendar from "./ContentCalendar";
import LinkToMp3 from "./LinkToMp3";
import ProjectsPanel from "./ProjectsPanel";
import WatermarkCard from "./WatermarkCard";
import { Button, Card, Notice, Progress, Waveform } from "./ui";

type Status =
  | { kind: "idle" }
  | { kind: "busy"; label: string; pct: number }
  | { kind: "error"; msg: string }
  | { kind: "ok"; msg: string };


export default function StepUpload() {
  const { audio, setStep } = useStudio();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const busy = status.kind === "busy";

  async function fromFile(f: File | undefined) {
    if (!f) return;
    if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|mp4|m4a|mov|wav|aac|ogg|webm|opus)$/i.test(f.name)) {
      setStatus({ kind: "error", msg: "Sirf audio ya video file chalegi (MP3, M4A, WAV, MP4…)." });
      return;
    }
    try {
      await processBlob(f, f.name, /\.mp3$/i.test(f.name) || f.type === "audio/mpeg");
    } catch (e) {
      setStatus({ kind: "error", msg: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Any audio/video blob → (MP3) → Media Tray → loaded for Step 2. */
  async function processBlob(src: Blob, srcName: string, isMp3: boolean) {
    try {
      const r = await ingestAudio(src, srcName, isMp3, (label, pct) => setStatus({ kind: "busy", label, pct }));
      setStatus({ kind: "ok", msg: r.message });
    } catch (e) {
      setStatus({ kind: "idle" });
      throw e;
    }
  }

  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio.blob) : null), [audio]);
  useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl]);
  const [playPct, setPlayPct] = useState(0);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ContentCalendar />
      <LinkToMp3 busyOutside={busy} onAudio={(blob, name) => processBlob(blob, name, false)} />
      <Card title="Ya file upload karo (agar link na chale)">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (!busy) void fromFile(e.dataTransfer.files[0]);
          }}
          onClick={() => !busy && fileRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            drag ? "border-accent bg-accent/5" : "border-line hover:border-neutral-500"
          }`}
        >
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-accent/15 text-2xl text-accent">♪</div>
          <p className="text-base font-semibold">Reel ki MP3 yahan drop karo ya click karo</p>
          <p className="mt-1 text-xs text-muted">MP3 · M4A · WAV · MP4 bhi chalega (audio nikal lenge)</p>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,video/*,.mp3,.m4a,.wav,.mp4,.mov"
            className="hidden"
            onChange={(e) => {
              void fromFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          File sirf aapke browser mein process hoti hai — kahin upload nahi hoti. Sirf wahi audio use karo jiske use ka aapko haq hai.
        </p>
        <div className="mt-4 space-y-2">
          {status.kind === "busy" && <Progress value={status.pct} label={status.label} />}
          {status.kind === "error" && <Notice kind="error">{status.msg}</Notice>}
          {status.kind === "ok" && <Notice kind="ok">{status.msg}</Notice>}
        </div>
      </Card>

      {audio && audioUrl && (
        <Card title="Loaded audio" right={<span className="text-xs text-muted">{formatTime(audio.duration)}</span>}>
          <p className="mb-2 truncate text-sm font-semibold">{audio.name}</p>
          <Waveform peaks={audio.peaks} progress={playPct} />
          <audio
            src={audioUrl}
            controls
            className="mt-2 h-9 w-full"
            onTimeUpdate={(e) => setPlayPct(e.currentTarget.currentTime / (e.currentTarget.duration || 1))}
          />
          <Button className="mt-4 w-full" onClick={() => setStep(2)}>
            Next: Scenes banao →
          </Button>
        </Card>
      )}

      <WatermarkCard />
      <ProjectsPanel />
    </div>
  );
}
