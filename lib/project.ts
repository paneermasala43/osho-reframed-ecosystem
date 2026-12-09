import { CAPTION_FONT } from "./fonts";
import { segmentsToWords } from "./planner";
import { END_CARD_SECONDS, scenesForLength } from "./platforms";
import type { Settings } from "./store";
import type { RenderProject, Scene, Segment } from "./types";

/** Build the renderer input for one output (full preview or a trimmed platform cut). */
export function buildProject(args: {
  scenes: Scene[];
  segments: Segment[];
  envelope: Float32Array;
  contentEnd: number;
  endCard: boolean;
  hook: string;
  settings: Settings;
  logo: HTMLImageElement | null;
  imageSlots?: RenderProject["imageSlots"];
}): RenderProject {
  const duration = args.contentEnd + (args.endCard ? END_CARD_SECONDS : 0.8);
  return {
    duration,
    contentEnd: args.contentEnd,
    fps: 30,
    scenes: scenesForLength(args.scenes, args.contentEnd, duration),
    words: segmentsToWords(args.segments),
    envelope: args.envelope,
    captions: args.settings.captions,
    hook: args.hook,
    progressBar: args.settings.progressBar,
    endCard: args.endCard,
    fontFamily: CAPTION_FONT,
    imageSlots: args.imageSlots?.some((s) => s.img) ? args.imageSlots : undefined,
    branding: {
      username: args.settings.username,
      logo: args.logo,
      showWatermark: args.settings.showWatermark,
    },
  };
}
