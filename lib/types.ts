export interface Segment {
  start: number;
  end: number;
  text: string;
}

export interface Word {
  start: number;
  end: number;
  text: string;
}

export const SCENE_KINDS = [
  "wide",
  "guru",
  "gesture",
  "disciples",
  "walk",
  "cosmos",
  "river",
  "ocean",
  "lotus",
  "seed",
  "cage",
  "birds",
  "mirror",
  "diya",
  "mountain",
  "thief",
  "king",
  "village",
  "woman",
  "child",
  "love",
  "moon",
  "sunrise",
  "rain",
] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];

/** Label + meaning. The meaning is also sent to the AI Scene Director. */
export const SCENE_INFO: Record<SceneKind, { label: string; meaning: string }> = {
  wide: { label: "Ashram wide (banyan tree)", meaning: "master under banyan tree with disciples at night; establishing shot, storytelling" },
  guru: { label: "Master close-up", meaning: "close-up of the master speaking; key statements, emotional lines" },
  gesture: { label: "Hand gesture close-up", meaning: "master's raised hand with light; emphasis, a punchline, 'listen', 'understand'" },
  disciples: { label: "Disciples listening", meaning: "disciples' faces listening; questions, reactions, the audience" },
  walk: { label: "Master walking with disciples", meaning: "journey, path, seeking, going, travel, life moving on" },
  cosmos: { label: "Cosmos / existence", meaning: "universe, god, existence, infinity, consciousness, the whole" },
  river: { label: "Flowing river", meaning: "flow, time, letting go, change, life moving" },
  ocean: { label: "Ocean waves", meaning: "vastness, the drop and the ocean, depth, merging, ego dissolving" },
  lotus: { label: "Blooming lotus", meaning: "blossoming, purity, growth from difficulty, awakening of beauty" },
  seed: { label: "Seed growing into tree", meaning: "potential, patience, growth, becoming, transformation" },
  cage: { label: "Cage breaking, bird freed", meaning: "freedom, bondage, mind's prison, liberation, rebellion" },
  birds: { label: "Birds flying at sunset", meaning: "freedom, flight, open sky, soaring, leaving the past" },
  mirror: { label: "Mirror / reflection", meaning: "self-knowledge, reflection, ego, seeing yourself, mind as mirror" },
  diya: { label: "Diya flame / light", meaning: "light, awareness, inner flame, meditation, darkness and light" },
  mountain: { label: "Meditating on misty mountain", meaning: "meditation, silence, stillness, solitude, peace" },
  thief: { label: "Thief in the night", meaning: "thief, stealing, sin, guilt, a person in a story doing wrong" },
  king: { label: "King on throne", meaning: "king, power, wealth, ambition, emperor, status, pride" },
  village: { label: "Village life", meaning: "society, ordinary people, the world, crowd, daily life, marketplace" },
  woman: { label: "Woman devotee", meaning: "a woman in the story, mother, devotion, a female character" },
  child: { label: "Child playing", meaning: "child, innocence, playfulness, wonder, childhood" },
  love: { label: "Love / two hearts", meaning: "love, relationship, compassion, togetherness, heart" },
  moon: { label: "Moonrise over lake", meaning: "night, moon, darkness, calm, mystery" },
  sunrise: { label: "Sunrise / awakening", meaning: "morning, new beginning, awakening, enlightenment, ending of a story" },
  rain: { label: "Rain / clouds", meaning: "sadness, cleansing, storm, tears, grace" },
};

export const CAMERAS = ["pushIn", "pullOut", "panLeft", "panRight", "rise", "drift"] as const;
export type Camera = (typeof CAMERAS)[number];

export const TRANSITIONS = ["cut", "fade", "flash", "zoom"] as const;
export type Transition = (typeof TRANSITIONS)[number];

export const GESTURES = ["explain", "point", "mudra", "offer", "heart", "bless", "open"] as const;
export type Gesture = (typeof GESTURES)[number];

export interface Scene {
  id: string;
  start: number;
  end: number;
  kind: SceneKind;
  camera: Camera;
  transition: Transition;
  gesture: Gesture;
  text: string;
}

export interface Branding {
  username: string; // without @
  logo: HTMLImageElement | ImageBitmap | null;
  showWatermark: boolean;
}

export interface RenderProject {
  duration: number; // total video length incl. end card
  contentEnd: number; // where the spoken content ends
  fps: number;
  scenes: Scene[];
  words: Word[];
  envelope: Float32Array;
  captions: boolean;
  hook: string;
  progressBar: boolean;
  endCard: boolean;
  fontFamily: string;
  branding: Branding;
  /** AI painting per time slot (Ken Burns); null image = drawn scene */
  imageSlots?: { start: number; end: number; img: ImageBitmap | null }[];
}

export type PlatformId = "instagram" | "youtube" | "facebook";

export interface PlatformPlan {
  id: PlatformId;
  label: string;
  /** null = full length */
  maxSeconds: number | null;
}

export interface AiPlan {
  hook?: string;
  scenes?: { start: number; end: number; kind: string; camera?: string; gesture?: string }[];
  captions?: {
    instagram?: string;
    youtube_title?: string;
    youtube_description?: string;
    facebook?: string;
  };
  hashtags?: string[];
  /** platform-ready caption + hashtags, written from the transcript (lib/captions.ts) */
  posts?: { instagram: string; youtube: string; facebook: string };
  /** English painting prompts, one per image slot, in story order */
  images?: string[];
}
