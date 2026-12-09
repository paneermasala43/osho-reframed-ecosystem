import type { Camera, Gesture, Scene, SceneKind, Segment, Transition, Word } from "./types";

/** Keyword → visual metaphor. Hindi (Devanagari), Hinglish and English. */
const KEYWORDS: [SceneKind, string[]][] = [
  ["thief", ["चोर", "चोरी", "लुटेर", "chor", "thief", "steal"]],
  ["king", ["राजा", "सम्राट", "महाराज", "राज", "बादशाह", "धन", "दौलत", "raja", "samrat", "king", "emperor", "throne", "wealth", "power"]],
  ["child", ["बच्च", "बालक", "बचपन", "शिशु", "bachch", "bachpan", "child", "kid", "innocen"]],
  ["woman", ["स्त्री", "औरत", "माँ", "मां", "पत्नी", "देवी", "मीरा", "stree", "aurat", "maa", "woman", "mother", "wife"]],
  ["love", ["प्रेम", "प्यार", "मोहब्बत", "करुणा", "दिल", "prem", "pyar", "love", "heart", "compassion"]],
  ["village", ["गाँव", "गांव", "बाज़ार", "बाजार", "समाज", "लोग", "भीड़", "दुनिया", "gaon", "bazaar", "samaj", "log", "village", "market", "society", "people", "crowd"]],
  ["walk", ["रास्त", "मार्ग", "यात्रा", "चल", "खोज", "raasta", "yatra", "path", "journey", "walk", "seek", "search"]],
  ["mountain", ["ध्यान", "मौन", "शांति", "शान्ति", "पहाड़", "पर्वत", "हिमालय", "dhyan", "maun", "shanti", "meditat", "silence", "mountain", "peace"]],
  ["seed", ["बीज", "पेड़", "वृक्ष", "उग", "विकास", "beej", "seed", "tree", "grow"]],
  ["birds", ["पक्षी", "पंछी", "चिड़िया", "उड़", "पंख", "panchhi", "bird", "fly", "wings"]],
  ["ocean", ["सागर", "समुद्र", "लहर", "बूँद", "बूंद", "saagar", "samudra", "ocean", "sea", "wave", "drop"]],
  ["diya", ["दीया", "दीये", "दीपक", "दीप", "ज्योति", "रोशनी", "प्रकाश", "लौ", "होश", "जागरूक", "deepak", "diya", "lamp", "flame", "light", "aware"]],
  ["lotus", ["कमल", "फूल", "खिल", "कीचड़", "kamal", "lotus", "flower", "bloom"]],
  ["river", ["नदी", "धारा", "बहत", "बहना", "पानी", "समय", "nadi", "river", "flow", "water", "time"]],
  ["cage", ["पिंजर", "बंधन", "जंजीर", "कैद", "मुक्त", "आज़ाद", "आजाद", "स्वतंत्र", "cage", "chain", "prison", "free"]],
  ["mirror", ["आईना", "आइना", "दर्पण", "प्रतिबिंब", "परछाई", "अहंकार", "मन ", "mirror", "reflection", "ego", "mind"]],
  ["cosmos", ["आकाश", "आसमान", "तारे", "ब्रह्मांड", "अस्तित्व", "अनंत", "परमात्मा", "भगवान", "ईश्वर", "sky", "star", "cosmos", "universe", "existence", "infinite", "god"]],
  ["sunrise", ["सुबह", "सूरज", "सूर्य", "भोर", "सवेरा", "जाग", "subah", "morning", "sunrise", "dawn", "awake"]],
  ["moon", ["चाँद", "चांद", "चंद्र", "रात", "अंधेर", "chand", "raat", "moon", "night", "dark"]],
  ["rain", ["बारिश", "वर्षा", "बादल", "आँसू", "आंसू", "दुख", "baarish", "rain", "cloud", "tears", "sad"]],
  ["disciples", ["शिष्य", "भिक्षु", "भिक्खु", "साधु", "शिष्यों", "पूछा", "प्रश्न", "सवाल", "disciple", "monk", "bhikshu", "asked", "question"]],
];

const GENERIC_METAPHORS: SceneKind[] = ["cosmos", "lotus", "river", "diya", "birds", "mountain", "ocean", "seed", "walk"];
const ROTATION: SceneKind[] = ["guru", "disciples", "gesture", "walk", "guru", "wide", "disciples", "gesture", "mountain"];

function matchKind(text: string): SceneKind | null {
  const t = text.toLowerCase();
  for (const [kind, words] of KEYWORDS) if (words.some((w) => t.includes(w.toLowerCase()))) return kind;
  return null;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Split transcript chunks into words with estimated per-word timings. */
export function segmentsToWords(segments: Segment[]): Word[] {
  const words: Word[] = [];
  for (const seg of segments) {
    const parts = seg.text.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    const weights = parts.map((p) => Math.max(2, p.length) + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    const span = Math.max(0.2, seg.end - seg.start);
    let t = seg.start;
    parts.forEach((p, i) => {
      const d = (weights[i] / total) * span;
      words.push({ start: t, end: t + d, text: p });
      t += d;
    });
  }
  return words;
}

/** Quiet moments in the audio (in seconds) — good places to cut. */
function findPauses(envelope: Float32Array, fps: number): number[] {
  const pauses: number[] = [];
  let run = 0;
  for (let i = 0; i < envelope.length; i++) {
    if (envelope[i] < 0.12) run++;
    else {
      if (run >= fps * 0.15) pauses.push((i - run / 2) / fps);
      run = 0;
    }
  }
  return pauses;
}

/**
 * Break the full audio into 3–5 s scenes. Cut points prefer sentence
 * boundaries, then audio pauses, and fall back to a fixed rhythm.
 */
export function planScenes(
  duration: number,
  segments: Segment[],
  envelope: Float32Array,
  fps: number
): Scene[] {
  const MIN = 3;
  const MAX = 5;
  const sentenceCuts = segments.flatMap((s) => [s.start, s.end]).filter((t) => t > 0.5 && t < duration - 0.5);
  const pauseCuts = findPauses(envelope, fps);

  const bounds: number[] = [0];
  let cur = 0;
  while (duration - cur > MAX) {
    const inWindow = (t: number) => t >= cur + MIN && t <= cur + MAX;
    const s = sentenceCuts.filter(inWindow);
    const p = pauseCuts.filter(inWindow);
    let next: number;
    if (s.length) next = s.reduce((a, b) => (Math.abs(b - cur - 4) < Math.abs(a - cur - 4) ? b : a));
    else if (p.length) next = p.reduce((a, b) => (Math.abs(b - cur - 4) < Math.abs(a - cur - 4) ? b : a));
    else next = cur + 4;
    bounds.push(next);
    cur = next;
  }
  if (duration - cur < 2 && bounds.length > 1) bounds.pop();
  bounds.push(duration);

  const cameras: Camera[] = ["pushIn", "panLeft", "pullOut", "panRight", "rise", "drift"];
  const transitions: Transition[] = ["fade", "cut", "zoom", "cut", "flash", "cut"];
  const gestures: Gesture[] = ["explain", "point", "bless", "mudra", "open", "heart", "offer"];

  const scenes: Scene[] = [];
  let rot = 0;
  let sinceMetaphor = 0;
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i];
    const end = bounds[i + 1];
    // a sentence belongs to the scene that contains its midpoint
    let own = segments.filter((s) => {
      const mid = (s.start + s.end) / 2;
      return mid >= start && mid < end;
    });
    if (!own.length) own = segments.filter((s) => s.end > start + 0.2 && s.start < end - 0.2);
    const text = own.map((s) => s.text.trim()).join(" ");
    const recent = scenes.slice(-3).map((s) => s.kind);
    let kind: SceneKind;
    const matched = matchKind(text);
    if (i === 0) kind = matched && matched !== "disciples" ? matched : "wide";
    else if (i === bounds.length - 2 && bounds.length > 4)
      kind = KEYWORDS.find(([k]) => k === "sunrise")![1].some((w) => text.toLowerCase().includes(w)) ? "sunrise" : matched && !recent.includes(matched) ? matched : "sunrise";
    else if (matched && !recent.includes(matched)) kind = matched;
    else if (sinceMetaphor >= 3) {
      let k = hash(text + i) % GENERIC_METAPHORS.length;
      kind = GENERIC_METAPHORS[k];
      for (let n = 0; recent.includes(kind) && n < GENERIC_METAPHORS.length; n++) kind = GENERIC_METAPHORS[++k % GENERIC_METAPHORS.length];
    } else {
      kind = ROTATION[rot++ % ROTATION.length];
      for (let n = 0; recent.slice(-2).includes(kind) && n < ROTATION.length; n++) kind = ROTATION[rot++ % ROTATION.length];
    }
    sinceMetaphor = ["wide", "guru", "gesture", "disciples"].includes(kind) ? sinceMetaphor + 1 : 0;
    scenes.push({
      id: `s${i}`,
      start,
      end,
      kind,
      camera: cameras[i % cameras.length],
      transition: i === 0 ? "fade" : transitions[i % transitions.length],
      gesture: gestures[i % gestures.length],
      text,
    });
  }
  return scenes;
}
