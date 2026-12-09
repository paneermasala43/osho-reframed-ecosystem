"use client";

import { useEffect, useState } from "react";
import { autoClean } from "@/lib/results";
import { useStudio } from "@/lib/store";
import Home from "./Home";
import AutopilotBar from "./AutopilotBar";
import Footer from "./Footer";
import MediaTray from "./MediaTray";
import StepRender from "./StepRender";
import StepScenes from "./StepScenes";
import StepUpload from "./StepUpload";

const STEPS = [
  { n: 1, label: "Reel Link → MP3", sub: "ya file upload" },
  { n: 2, label: "Scenes + AI Director", sub: "Transcribe · animate" },
  { n: 3, label: "Render 3 Platforms", sub: "IG · YT · FB" },
] as const;

export default function Studio() {
  const { step, setStep, audio, scenes, refreshMedia, media, trayOpen, setTrayOpen, hydrateSettings, view, setView } = useStudio();
  const [light, setLight] = useState(false);

  useEffect(() => {
    hydrateSettings();
    void autoClean().finally(() => refreshMedia());
    setLight(document.documentElement.classList.contains("light"));
  }, [refreshMedia, hydrateSettings]);

  function toggleTheme() {
    const next = !light;
    setLight(next);
    document.documentElement.classList.toggle("light", next);
    try {
      localStorage.setItem("ore.theme", next ? "light" : "dark");
    } catch {}
  }

  const rendering = useStudio((s) => s.rendering);
  const unlocked = (n: number) =>
    (!rendering || n === step) && (n === 1 || (n === 2 && !!audio) || (n === 3 && !!audio && scenes.length > 0));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-4 py-3">
          <button onClick={() => setView("home")} className="flex min-w-0 items-center gap-3 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/dp.png" alt="OSHO REFRAMED" className="h-9 w-9 shrink-0 rounded-full border border-accent/60 object-cover" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold leading-tight tracking-wide">OSHO REFRAMED</span>
              <span className="block truncate text-[11px] text-muted">Reel link → 3 videos, ek click mein</span>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={toggleTheme}
              title={light ? "Dark mode" : "Light mode"}
              aria-label="Light / dark mode"
              className="grid h-9 w-9 place-items-center rounded-lg border border-line text-base hover:border-accent"
            >
              {light ? "🌙" : "☀️"}
            </button>
            <button
              onClick={() => setView(view === "home" ? "advanced" : "home")}
              className="rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:border-accent"
            >
              {view === "home" ? "⚙ Advanced" : "← Home"}
            </button>
          </div>
        </div>
        {view === "advanced" && (
        <nav className="mx-auto grid max-w-[1500px] grid-cols-3 gap-2 px-4 pb-3">
          {STEPS.map((s) => {
            const active = step === s.n;
            const ok = unlocked(s.n);
            return (
              <button
                key={s.n}
                disabled={!ok}
                onClick={() => setStep(s.n)}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition disabled:opacity-35 ${
                  active ? "border-accent bg-accent/10" : "border-line hover:border-accent/50"
                }`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                    active ? "bg-accent text-black" : "border border-line text-muted"
                  }`}
                >
                  {s.n}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold sm:text-sm">{s.label}</span>
                  <span className="hidden truncate text-[11px] text-muted sm:block">{s.sub}</span>
                </span>
              </button>
            );
          })}
          <button onClick={() => setTrayOpen(!trayOpen)} className="col-span-3 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold lg:hidden">
            Media Tray ({media.length})
          </button>
        </nav>
        )}
      </header>

      <div className="mx-auto flex w-full max-w-[1500px] flex-1 gap-5 px-4 py-5">
        <main className="min-w-0 flex-1">
          {view === "home" && <Home />}
          {/* the pipeline steps stay mounted (hidden on Home) because they run the one-click stages */}
          <div className={view === "home" ? "hidden" : ""}>
            {step === 1 && <StepUpload />}
            {step === 2 && <StepScenes />}
            {step === 3 && <StepRender />}
          </div>
        </main>
        {view === "advanced" && <MediaTray />}
      </div>
      <AutopilotBar />
      <Footer />
    </div>
  );
}
