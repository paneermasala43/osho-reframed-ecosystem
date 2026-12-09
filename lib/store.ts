"use client";

import { create } from "zustand";
import { computeEnvelope, computePeaks, decodeToAudioBuffer } from "./audio";
import { ENV_FPS } from "./engine/render";
import { listMedia, MediaItem } from "./mediaStore";
import type { ImageSlot } from "./aiImages";
import type { AiPlan, Scene, Segment } from "./types";

export interface LoadedAudio {
  mediaId: string;
  name: string;
  blob: Blob;
  buffer: AudioBuffer;
  duration: number;
  peaks: number[];
  envelope: Float32Array;
}

export interface Settings {
  username: string;
  logoSrc: string;
  showWatermark: boolean;
  captions: boolean;
  progressBar: boolean;
  music: boolean;
  musicVolume: number;
}

const SETTINGS_KEY = "ore.settings";
const DEFAULT_SETTINGS: Settings = {
  username: "osho.reframed",
  logoSrc: "/brand/dp.png",
  showWatermark: true,
  captions: true,
  progressBar: false,
  music: true,
  musicVolume: 0.35,
};
function loadSettings(): Settings {
  const d = DEFAULT_SETTINGS;
  if (typeof window === "undefined") return d;
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    const logo = localStorage.getItem("ore.logo");
    return { ...d, ...s, logoSrc: logo || d.logoSrc };
  } catch {
    return d;
  }
}

export interface RenderOutput {
  id: import("./types").PlatformId;
  video: Blob;
  url: string;
  cover: Blob;
  coverUrl: string;
  length: number;
}

/** One-click pipeline: reel → MP3 → transcribe → AI scenes → render 3 videos. */
export interface Autopilot {
  code: string; // reel shortcode being made
  stage: "fetch" | "scenes" | "images" | "render";
  label: string;
  queue: string[]; // codes waiting after this one
}

interface StudioState {
  view: "home" | "advanced";
  setView: (v: "home" | "advanced") => void;
  slots: ImageSlot[];
  setSlots: (s: ImageSlot[]) => void;
  autopilot: Autopilot | null;
  setAutopilot: (a: Autopilot | null) => void;
  patchAutopilot: (p: Partial<Autopilot>) => void;
  rendering: boolean;
  setRendering: (v: boolean) => void;
  outputs: RenderOutput[];
  setOutputs: (o: RenderOutput[]) => void;
  settings: Settings;
  updateSettings: (p: Partial<Settings>) => void;
  hydrateSettings: () => void;
  step: 1 | 2 | 3;
  audio: LoadedAudio | null;
  segments: Segment[];
  scenes: Scene[];
  ai: AiPlan;
  projectId: string | null;
  media: MediaItem[];
  trayOpen: boolean;
  setStep: (s: 1 | 2 | 3) => void;
  setSegments: (s: Segment[]) => void;
  setScenes: (s: Scene[]) => void;
  setAi: (a: AiPlan) => void;
  setProjectId: (id: string | null) => void;
  setTrayOpen: (v: boolean) => void;
  refreshMedia: () => Promise<void>;
  loadAudio: (item: Pick<MediaItem, "id" | "name" | "blob">) => Promise<void>;
}

export const useStudio = create<StudioState>((set, get) => ({
  view: "advanced",
  setView: (view) => set({ view }),
  slots: [],
  setSlots: (slots) => set({ slots }),
  autopilot: null,
  setAutopilot: (autopilot) => set({ autopilot }),
  patchAutopilot: (p) => {
    const a = get().autopilot;
    if (a) set({ autopilot: { ...a, ...p } });
  },
  rendering: false,
  setRendering: (rendering) => set({ rendering }),
  outputs: [],
  setOutputs: (outputs) => {
    // free the old object URLs that are no longer used
    const keep = new Set(outputs.flatMap((o) => [o.url, o.coverUrl]));
    get().outputs.forEach((o) => [o.url, o.coverUrl].forEach((u) => !keep.has(u) && URL.revokeObjectURL(u)));
    set({ outputs });
  },
  settings: DEFAULT_SETTINGS, // real values are loaded in Studio's useEffect (avoids hydration mismatch)
  hydrateSettings: () => set({ settings: loadSettings() }),
  updateSettings: (p) => {
    const settings = { ...get().settings, ...p };
    set({ settings });
    try {
      // the logo is stored separately (branding.ts) because it can be large
      const { logoSrc: _logo, ...rest } = settings;
      void _logo;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
    } catch {}
  },
  step: 1,
  audio: null,
  segments: [],
  scenes: [],
  ai: {},
  projectId: null,
  media: [],
  trayOpen: false,
  setStep: (step) => set({ step }),
  setSegments: (segments) => set({ segments }),
  setScenes: (scenes) => set({ scenes }),
  setAi: (ai) => set({ ai }),
  setProjectId: (projectId) => set({ projectId }),
  setTrayOpen: (trayOpen) => set({ trayOpen }),
  refreshMedia: async () => set({ media: await listMedia() }),
  loadAudio: async (item) => {
    const buffer = await decodeToAudioBuffer(item.blob);
    set({
      audio: {
        mediaId: item.id,
        name: item.name,
        blob: item.blob,
        buffer,
        duration: buffer.duration,
        peaks: computePeaks(buffer),
        envelope: computeEnvelope(buffer, ENV_FPS),
      },
      segments: [],
      scenes: [],
      ai: {},
      slots: [],
      projectId: null,
    });
    get().setOutputs([]);
  },
}));
