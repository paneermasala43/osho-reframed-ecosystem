import type { RenderProject, Scene, Word } from "../types";
import { Cam, drawSceneKind, FrameInfo, sceneBase } from "./scenes";
import { clamp, Ctx, easeInOut, easeOut, H, lerp, noise, W } from "./util";

export const ENV_FPS = 30;
const TRANSITION = 0.35;
/** Subtitle centre line: low on screen, but above Reels/Shorts caption & button UI. */
const CAPTION_Y = 1470;

interface CaptionGroup {
  start: number;
  end: number;
  words: Word[];
}

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(test).width > maxW) {
      out.push(line);
      line = w;
    } else line = test;
  }
  if (line) out.push(line);
  return out;
}

function buildGroups(words: Word[], maxChars = 28, maxWords = 6): CaptionGroup[] {
  const groups: CaptionGroup[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) groups.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur });
    cur = [];
  };
  for (const w of words) {
    const chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    const gap = cur.length ? w.start - cur[cur.length - 1].end : 0;
    if (cur.length && (chars > maxChars || cur.length >= maxWords || gap > 0.6)) flush();
    cur.push(w);
    if (/[।.!?,]$/.test(w.text)) flush();
  }
  flush();
  return groups;
}

function cameraFor(scene: Scene, t: number, lt: number, extraZoom: number): Cam {
  const base = sceneBase(scene.kind);
  const dur = Math.max(0.5, scene.end - scene.start);
  const u = easeInOut(clamp(lt / dur));
  let { x, y, zoom } = base;
  switch (scene.camera) {
    case "pushIn":
      zoom *= lerp(1, 1.14, u);
      break;
    case "pullOut":
      zoom *= lerp(1.14, 1, u);
      break;
    case "panLeft":
      x += lerp(70, -70, u);
      zoom *= 1.06;
      break;
    case "panRight":
      x += lerp(-70, 70, u);
      zoom *= 1.06;
      break;
    case "rise":
      y += lerp(90, -90, u);
      zoom *= 1.06;
      break;
    case "drift":
      x += Math.sin(lt * 0.6) * 30;
      y += Math.cos(lt * 0.5) * 20;
      zoom *= 1.05 + 0.03 * Math.sin(lt * 0.4);
      break;
  }
  // subtle handheld float
  x += noise(t * 0.7, 11) * 6;
  y += noise(t * 0.6, 12) * 6;
  return { x, y, zoom: zoom * extraZoom };
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export class Renderer {
  private groups: CaptionGroup[] = [];
  private off: AnyCanvas | null = null;
  private grain: AnyCanvas | null = null;
  private project!: RenderProject;

  constructor(project: RenderProject) {
    this.setProject(project);
  }

  setProject(p: RenderProject) {
    this.project = p;
    this.groups = buildGroups(p.words.filter((w) => w.start < p.contentEnd - 0.05));
  }

  private sceneIndex(t: number) {
    const s = this.project.scenes;
    if (!s.length) return -1;
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].start <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private frameInfo(scene: Scene, t: number): FrameInfo {
    const env = this.project.envelope;
    const e =
      env.length && t < this.project.contentEnd
        ? env[Math.min(env.length - 1, Math.max(0, Math.floor(t * ENV_FPS)))]
        : 0;
    const dur = Math.max(0.5, scene.end - scene.start);
    const lt = t - scene.start;
    return {
      t,
      lt,
      u: clamp(lt / dur),
      dur,
      mouth: clamp((e - 0.12) * 1.6) * (0.7 + 0.3 * Math.sin(t * 28)),
      emphasis: e,
      blink: (t * 0.29 + 0.13) % 1 < 0.032,
      scene,
      seed: scene.start,
    };
  }

  private drawScene(ctx: Ctx, scene: Scene, t: number, extraZoom = 1) {
    const f = this.frameInfo(scene, t);
    const cam = cameraFor(scene, t, f.lt, extraZoom);
    ctx.save();
    drawSceneKind(ctx, scene.kind, f, cam);
    ctx.restore();
  }

  /** AI painting with a slow Ken Burns move (direction changes per slot). */
  private drawPainting(ctx: Ctx, i: number, t: number, alpha: number) {
    const slot = this.project.imageSlots![i];
    const img = slot.img!;
    const end = Number.isFinite(slot.end) ? slot.end : this.project.duration;
    const u = easeInOut(clamp((t - slot.start) / Math.max(1, end - slot.start)));
    const cover = Math.max(W / img.width, H / img.height);
    let zoom = 1.06;
    let dx = 0;
    let dy = 0;
    switch (i % 4) {
      case 0:
        zoom = lerp(1.04, 1.18, u);
        break;
      case 1:
        zoom = 1.14;
        dx = lerp(-1, 1, u);
        break;
      case 2:
        zoom = lerp(1.2, 1.05, u);
        break;
      case 3:
        zoom = 1.14;
        dy = lerp(1, -1, u);
        break;
    }
    const w = img.width * cover * zoom;
    const h = img.height * cover * zoom;
    const x = (W - w) / 2 + dx * ((w - W) / 2);
    const y = (H - h) / 2 + dy * ((h - H) / 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }

  /**
   * Draw the frame at time t. The canvas may be any size with a 9:16 ratio;
   * all drawing happens in a 1080×1920 logical space.
   */
  draw(ctx: Ctx, t: number) {
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const scale = cw / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);

    const i = this.sceneIndex(t);
    if (i < 0) return;
    const scenes = this.project.scenes;
    const scene = scenes[i];
    const lt = t - scene.start;
    const inTransition = i > 0 && lt < TRANSITION;
    const p = inTransition ? lt / TRANSITION : 1;

    const slots = this.project.imageSlots;
    const si = slots ? slots.findIndex((x) => t >= x.start && t < x.end) : -1;
    if (slots && si >= 0 && slots[si].img) {
      this.drawPainting(ctx, si, t, 1);
      const XF = 0.8;
      const into = t - slots[si].start;
      if (si > 0 && into < XF) {
        const a = 1 - easeInOut(into / XF);
        if (slots[si - 1].img) this.drawPainting(ctx, si - 1, t, a);
        else {
          ctx.save();
          ctx.globalAlpha = a;
          this.drawScene(ctx, scene, t);
          ctx.restore();
        }
      }
    } else {
    const extraZoom = inTransition && scene.transition === "zoom" ? 1 + 0.22 * (1 - easeOut(p)) : 1;
    this.drawScene(ctx, scene, t, extraZoom);

    if (inTransition && scene.transition === "fade") {
      if (!this.off || this.off.width !== cw || this.off.height !== ch) this.off = makeCanvas(cw, ch);
      const octx = this.off.getContext("2d") as Ctx;
      octx.setTransform(scale, 0, 0, scale, 0, 0);
      octx.fillStyle = "#000";
      octx.fillRect(0, 0, W, H);
      this.drawScene(octx, scenes[i - 1], t);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1 - easeInOut(p);
      ctx.drawImage(this.off as CanvasImageSource, 0, 0);
      ctx.restore();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }
    if (inTransition && (scene.transition === "flash" || scene.transition === "zoom")) {
      const a = scene.transition === "flash" ? (1 - p) ** 2 * 0.85 : (1 - p) ** 2 * 0.3;
      ctx.fillStyle = `rgba(255,248,230,${a})`;
      ctx.fillRect(0, 0, W, H);
    }
    }

    // fade in from black
    const fadeIn = clamp(t / 0.6);
    if (fadeIn < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - fadeIn})`;
      ctx.fillRect(0, 0, W, H);
    }

    this.vignette(ctx);
    this.film(ctx, t, scale);
    const p2 = this.project;
    if (p2.captions && t < p2.contentEnd + 0.2) this.captions(ctx, t);
    if (p2.hook) this.hook(ctx, t);
    if (p2.endCard && t > p2.contentEnd) this.endCard(ctx, t);
    else if (!p2.endCard) {
      // plain soft fade at the very end
      const fo = clamp((p2.duration - t) / 0.8);
      if (fo < 1) {
        ctx.fillStyle = `rgba(0,0,0,${1 - fo})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
    if (p2.branding.showWatermark && !(p2.endCard && t > p2.contentEnd + 0.3)) this.watermark(ctx);
    if (p2.progressBar) this.progress(ctx, t);
  }

  /* ---------------- branding & overlays ---------------- */

  private drawLogo(ctx: Ctx, cx: number, cy: number, r: number) {
    const logo = this.project.branding.logo;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    if (logo) {
      ctx.save();
      ctx.clip();
      const lw = (logo as HTMLImageElement).naturalWidth || logo.width;
      const lh = (logo as HTMLImageElement).naturalHeight || logo.height;
      const k = Math.max((r * 2) / lw, (r * 2) / lh);
      ctx.drawImage(logo as CanvasImageSource, cx - (lw * k) / 2, cy - (lh * k) / 2, lw * k, lh * k);
      ctx.restore();
    } else {
      ctx.fillStyle = "#e8c48a";
      ctx.fill();
    }
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** Small DP + @username, top-left inside the platform-safe zone. */
  private watermark(ctx: Ctx) {
    const { username } = this.project.branding;
    const x = 52;
    const y = 190;
    const r = 34;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 10;
    this.drawLogo(ctx, x + r, y, r);
    if (username) {
      ctx.font = `700 34px ${this.project.fontFamily}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`@${username}`, x + r * 2 + 14, y + 1);
    }
    ctx.restore();
  }

  private progress(ctx: Ctx, t: number) {
    const d = this.project.duration || 1;
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(0, 0, W, 8);
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(0, 0, W * clamp(t / d), 8);
  }

  /** Big hook line for the first ~2.8 s — stops the scroll. */
  private hook(ctx: Ctx, t: number) {
    const END = 2.8;
    if (t > END) return;
    const a = Math.min(clamp(t / 0.25), clamp((END - t) / 0.4));
    if (a <= 0) return;
    const text = this.project.hook.trim();
    ctx.save();
    ctx.globalAlpha = a;
    const size = 76;
    ctx.font = `800 ${size}px ${this.project.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrap(ctx, text, 900).slice(0, 3);
    const lh = size * 1.25;
    const cy = 560;
    const top = cy - ((lines.length - 1) * lh) / 2;
    const band = ctx.createLinearGradient(0, top - 160, 0, top + lines.length * lh + 120);
    band.addColorStop(0, "rgba(0,0,0,0)");
    band.addColorStop(0.5, "rgba(0,0,0,0.5)");
    band.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, top - 160, W, lines.length * lh + 280);
    const s = 0.92 + 0.08 * easeOut(t / 0.35);
    ctx.translate(W / 2, cy);
    ctx.scale(s, s);
    ctx.translate(-W / 2, -cy);
    lines.forEach((ln, i) => {
      ctx.lineWidth = 12;
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.lineJoin = "round";
      ctx.strokeText(ln, W / 2, top + i * lh);
      ctx.fillStyle = i === 0 ? "#f2c14e" : "#ffffff";
      ctx.fillText(ln, W / 2, top + i * lh);
    });
    ctx.restore();
  }

  /** Follow card after the content ends (smooth, never an abrupt stop). */
  private endCard(ctx: Ctx, t: number) {
    const p = this.project;
    const k = easeInOut(clamp((t - p.contentEnd) / 0.7));
    ctx.save();
    ctx.fillStyle = `rgba(8,6,4,${0.84 * k})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = k;
    const cy = 860;
    const pulse = 1 + Math.sin((t - p.contentEnd) * 3) * 0.015;
    this.drawLogo(ctx, W / 2, cy, 150 * pulse);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 64px ${p.fontFamily}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(p.branding.username ? `@${p.branding.username}` : "Follow for more", W / 2, cy + 230);
    ctx.font = `600 40px ${p.fontFamily}`;
    ctx.fillStyle = "#f2c14e";
    ctx.fillText("Follow for daily wisdom", W / 2, cy + 305);
    ctx.restore();
  }

  private vignette(ctx: Ctx) {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  private film(ctx: Ctx, t: number, scale: number) {
    if (!this.grain) {
      this.grain = makeCanvas(256, 256);
      const g = this.grain.getContext("2d") as Ctx;
      const img = g.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }
    const pattern = ctx.createPattern(this.grain as CanvasImageSource, "repeat");
    if (!pattern) return;
    const ox = Math.floor((Math.sin(t * 97) * 0.5 + 0.5) * 256);
    const oy = Math.floor((Math.cos(t * 71) * 0.5 + 0.5) * 256);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, -ox, -oy);
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, W * scale + 512, H * scale + 512);
    ctx.restore();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  private captions(ctx: Ctx, t: number) {
    let g: CaptionGroup | undefined;
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const c = this.groups[i];
      if (c.start - 0.05 <= t) {
        if (t < c.end + 0.3) g = c;
        break;
      }
    }
    if (!g) return;
    const intro = easeOut((t - g.start) / 0.18);
    const outro = clamp((g.end + 0.3 - t) / 0.15);
    const pop = 0.94 + 0.06 * intro;
    const size = 62;
    ctx.save();
    ctx.globalAlpha = Math.min(intro, outro);

    ctx.font = `700 ${size}px ${this.project.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const space = ctx.measureText(" ").width;
    const maxW = 860;
    const lines: { words: Word[]; width: number }[] = [];
    let line: Word[] = [];
    let lw = 0;
    for (const w of g.words) {
      const ww = ctx.measureText(w.text).width;
      if (line.length && lw + space + ww > maxW) {
        lines.push({ words: line, width: lw });
        line = [];
        lw = 0;
      }
      lw += (line.length ? space : 0) + ww;
      line.push(w);
    }
    if (line.length) lines.push({ words: line, width: lw });
    const lh = size * 1.42;
    const y0 = CAPTION_Y - ((lines.length - 1) * lh) / 2;
    ctx.translate(W / 2, CAPTION_Y);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -CAPTION_Y);
    // one soft rounded plate behind all lines — clean, readable, professional
    const plateW = Math.max(...lines.map((l) => l.width)) + 64;
    const plateH = lines.length * lh + 26;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.roundRect(W / 2 - plateW / 2, y0 - lh / 2 - 13, plateW, plateH, 22);
    ctx.fill();
    lines.forEach((ln, li) => {
      let x = W / 2 - ln.width / 2;
      const y = y0 + li * lh;
      for (const w of ln.words) {
        const ww = ctx.measureText(w.text).width;
        const active = t >= w.start && t < w.end + 0.05;
        const spoken = t >= w.end;
        ctx.fillStyle = active ? "#f2c14e" : spoken ? "#ffffff" : "rgba(255,255,255,0.78)";
        ctx.fillText(w.text, x + ww / 2, y);
        x += ww + space;
      }
    });
    ctx.restore();
  }
}
