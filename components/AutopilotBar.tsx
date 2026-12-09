"use client";

import { useEffect, useRef, useState } from "react";
import { autopilotNext, reelUrl } from "@/lib/calendar";
import { fetchReelAudio, ingestAudio } from "@/lib/linkAudio";
import { useStudio } from "@/lib/store";

/**
 * Always mounted. Runs the "fetch" stage of the one-click pipeline (reel → MP3 → loaded)
 * and shows a sticky status bar. Step 2 and Step 3 run their own stages automatically.
 */
export default function AutopilotBar() {
  const autopilot = useStudio((s) => s.autopilot);
  const setStep = useStudio((s) => s.setStep);
  const view = useStudio((s) => s.view);
  const ran = useRef("");
  const [lastError, setLastError] = useState("");

  useEffect(() => {
    if (!autopilot || autopilot.stage !== "fetch") return;
    const key = `${autopilot.code}:fetch`;
    if (ran.current === key) return;
    ran.current = key;
    const { patchAutopilot } = useStudio.getState();
    (async () => {
      try {
        setStep(1);
        const blob = await fetchReelAudio(reelUrl(autopilot.code), "auto", (label) => patchAutopilot({ label }));
        if (useStudio.getState().autopilot?.code !== autopilot.code) return; // stopped meanwhile
        await ingestAudio(blob, `reel-${autopilot.code}.mp3`, false, (label) => patchAutopilot({ label }));
        if (useStudio.getState().autopilot?.code !== autopilot.code) return;
        patchAutopilot({ stage: "scenes", label: "Transcription shuru…" });
        setStep(2);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setLastError(`${autopilot.code}: ${msg}`);
        autopilotNext({ at: Date.now(), ok: false, error: msg });
      }
    })();
  }, [autopilot, setStep]);

  if ((!autopilot && !lastError) || view === "home") return null;

  const stageName = autopilot ? { fetch: "1/4 MP3", scenes: "2/4 Scenes + AI", images: "3/4 AI paintings", render: "4/4 Render" }[autopilot.stage] : "";
  return (
    <div className="fixed inset-x-0 bottom-9 z-40 mx-auto w-[min(720px,calc(100%-24px))] rounded-xl border border-accent/50 bg-[#15110b]/95 p-3 text-xs shadow-2xl backdrop-blur">
      {autopilot ? (
        <div className="flex items-center gap-3">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              🤖 Auto video · {stageName} · <span className="text-muted">reel {autopilot.code}</span>
              {autopilot.queue.length > 0 && <span className="text-accent"> · {autopilot.queue.length} aur line mein</span>}
            </p>
            <p className="truncate text-muted">{autopilot.label}</p>
          </div>
          <button
            onClick={() => useStudio.getState().setAutopilot(null)}
            className="rounded-md border border-red-800 px-2.5 py-1 font-semibold text-red-400 hover:bg-red-950/40"
          >
            Stop
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-red-400">Ek reel nahi bana: {lastError}</p>
          <button onClick={() => setLastError("")} className="text-muted">
            ✕
          </button>
        </div>
      )}
      {autopilot && lastError && <p className="mt-1 truncate text-[11px] text-red-400">Pichhla skip hua: {lastError}</p>}
      {autopilot && <p className="mt-1 text-[10px] text-muted">Ye tab khula rakho jab tak videos ban rahe hain. Ban'ne ke baad sab Media Tray mein milenge.</p>}
    </div>
  );
}
