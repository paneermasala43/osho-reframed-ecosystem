import type { Gesture, Scene, SceneKind } from "../types";
import { drawDisciple, drawGuru, drawThief } from "./characters";
import { drawChild, drawPerson, heart } from "./people";
import { clamp, Ctx, easeOut, ellipse, glow, H, lerp, mix, noise, rgba, rnd, smooth, W } from "./util";

export interface FrameInfo {
  t: number; // global time
  lt: number; // time since scene start
  u: number; // 0..1 scene progress
  dur: number;
  mouth: number;
  emphasis: number;
  blink: boolean;
  scene: Scene;
  seed: number;
}

export interface Cam {
  x: number;
  y: number;
  zoom: number;
}

/** Apply a parallax layer transform; depth 0 = static far plane, 1 = main plane. */
export function layer(ctx: Ctx, cam: Cam, depth: number, fn: () => void) {
  const z = 1 + (cam.zoom - 1) * depth;
  const fx = W / 2 + (cam.x - W / 2) * depth;
  const fy = H / 2 + (cam.y - H / 2) * depth;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(z, z);
  ctx.translate(-fx, -fy);
  fn();
  ctx.restore();
}

export function sceneBase(kind: SceneKind): Cam {
  switch (kind) {
    case "wide":
    case "sunrise":
    case "rain":
      return { x: 540, y: 1150, zoom: 1.08 };
    case "guru":
      return { x: 540, y: 980, zoom: 1.02 };
    case "gesture":
      return { x: 600, y: 1080, zoom: 1.02 };
    case "disciples":
      return { x: 540, y: 1260, zoom: 1.05 };
    case "thief":
      return { x: 560, y: 1200, zoom: 1.06 };
    case "walk":
    case "village":
    case "king":
    case "woman":
    case "child":
      return { x: 540, y: 1250, zoom: 1.05 };
    default:
      return { x: 540, y: 1000, zoom: 1.03 };
  }
}

/* ------------------------------ palette ------------------------------ */
interface Pal {
  skyTop: string;
  skyMid: string;
  horizon: string;
  hillFar: string;
  hillNear: string;
  groundTop: string;
  groundBot: string;
  canopy: string;
  canopyLight: string;
  trunk: string;
}
const NIGHT: Pal = {
  skyTop: "#05071d",
  skyMid: "#171544",
  horizon: "#45306f",
  hillFar: "#262a57",
  hillNear: "#1b3438",
  groundTop: "#2f3d26",
  groundBot: "#141c10",
  canopy: "#173d2a",
  canopyLight: "#3c7a52",
  trunk: "#3f2b1f",
};
const DAWN: Pal = {
  skyTop: "#2a2d6e",
  skyMid: "#c95b78",
  horizon: "#ffb469",
  hillFar: "#7b5689",
  hillNear: "#3d5843",
  groundTop: "#6a7140",
  groundBot: "#2f3a1c",
  canopy: "#2b5a35",
  canopyLight: "#76ad62",
  trunk: "#5a3c27",
};
function pal(m: number): Pal {
  const out = {} as Pal;
  (Object.keys(NIGHT) as (keyof Pal)[]).forEach((k) => (out[k] = mix(NIGHT[k], DAWN[k], m)));
  return out;
}

/* ---------------------------- primitives ---------------------------- */
function sky(ctx: Ctx, p: Pal, horizonY = 1300) {
  const g = ctx.createLinearGradient(0, -300, 0, horizonY);
  g.addColorStop(0, p.skyTop);
  g.addColorStop(0.6, p.skyMid);
  g.addColorStop(1, p.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(-500, -500, W + 1000, horizonY + 900);
}

function stars(ctx: Ctx, t: number, n: number, alpha: number, maxY = 1150) {
  if (alpha <= 0) return;
  for (let i = 0; i < n; i++) {
    const x = rnd(i) * (W + 800) - 400;
    const y = rnd(i + 500) * (maxY + 300) - 300;
    const r = 0.8 + rnd(i + 900) * 2.4;
    const tw = 0.45 + 0.55 * Math.sin(t * (0.8 + rnd(i + 3) * 2.5) + i);
    ctx.fillStyle = `rgba(255,250,235,${alpha * tw})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 2.7) glow(ctx, x, y, r * 6, "#cfe3ff", alpha * tw * 0.35);
  }
}

function moon(ctx: Ctx, x: number, y: number, r: number, alpha = 1) {
  glow(ctx, x, y, r * 6, "#a9b8ff", 0.35 * alpha);
  glow(ctx, x, y, r * 2.4, "#fff3d6", 0.5 * alpha);
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, rgba("#fffaf0", alpha));
  g.addColorStop(1, rgba("#e9dcc0", alpha));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba("#cbbd9f", 0.45 * alpha);
  for (const [dx, dy, rr] of [
    [-0.3, -0.2, 0.18],
    [0.25, 0.1, 0.12],
    [-0.05, 0.35, 0.1],
  ])
    ellipse(ctx, x + dx * r, y + dy * r, rr * r, rr * r), ctx.fill();
}

function hills(ctx: Ctx, baseY: number, amp: number, color: string, seed: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-500, H + 400);
  for (let x = -500; x <= W + 500; x += 30) {
    const y = baseY - amp * (0.55 * Math.sin(x * 0.0042 + seed) + 0.3 * Math.sin(x * 0.011 + seed * 2.3) + 0.15 * Math.sin(x * 0.027 + seed));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 500, H + 400);
  ctx.closePath();
  ctx.fill();
}

function smallTree(ctx: Ctx, x: number, y: number, s: number, color: string, trunk: string) {
  ctx.fillStyle = trunk;
  ctx.fillRect(x - 5 * s, y - 50 * s, 10 * s, 50 * s);
  ctx.fillStyle = color;
  ellipse(ctx, x, y - 80 * s, 34 * s, 46 * s);
  ctx.fill();
  ellipse(ctx, x - 20 * s, y - 60 * s, 24 * s, 28 * s);
  ctx.fill();
  ellipse(ctx, x + 22 * s, y - 62 * s, 24 * s, 28 * s);
  ctx.fill();
}

function ground(ctx: Ctx, y: number, p: Pal, t: number) {
  const g = ctx.createLinearGradient(0, y, 0, H + 200);
  g.addColorStop(0, p.groundTop);
  g.addColorStop(1, p.groundBot);
  ctx.fillStyle = g;
  ctx.fillRect(-500, y, W + 1000, H + 600 - y);
  ctx.strokeStyle = rgba(p.canopyLight, 0.5);
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    const gx = rnd(i + 40) * (W + 600) - 300;
    const gy = y + 30 + rnd(i + 80) * (H - y + 100);
    const sw = Math.sin(t * 1.5 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 6 + sw, gy - 18);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 7 + sw, gy - 22);
    ctx.stroke();
  }
}

function banyan(ctx: Ctx, x: number, baseY: number, s: number, t: number, p: Pal) {
  const cx = x + 40 * s;
  const cy = baseY - 860 * s;
  // aerial roots
  ctx.strokeStyle = rgba(p.trunk, 0.95);
  ctx.lineCap = "round";
  for (let i = 0; i < 16; i++) {
    const rx = cx + (rnd(i + 7) - 0.5) * 900 * s;
    const top = cy + 120 * s + rnd(i + 11) * 80 * s;
    const sway = Math.sin(t * 0.7 + i) * 8 * s;
    ctx.lineWidth = (3 + rnd(i) * 4) * s;
    ctx.beginPath();
    ctx.moveTo(rx, top);
    ctx.quadraticCurveTo(rx + sway, (top + baseY) / 2, rx + sway * 1.5, baseY - rnd(i + 3) * 60 * s);
    ctx.stroke();
  }
  // trunk
  const tg = ctx.createLinearGradient(x - 120 * s, 0, x + 120 * s, 0);
  tg.addColorStop(0, mix(p.trunk, "#000000", 0.35));
  tg.addColorStop(0.5, p.trunk);
  tg.addColorStop(1, mix(p.trunk, "#000000", 0.5));
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(x - 170 * s, baseY);
  ctx.bezierCurveTo(x - 90 * s, baseY - 40 * s, x - 70 * s, baseY - 200 * s, x - 80 * s, baseY - 420 * s);
  ctx.bezierCurveTo(x - 90 * s, baseY - 560 * s, x - 40 * s, baseY - 680 * s, x + 20 * s, baseY - 760 * s);
  ctx.lineTo(x + 90 * s, baseY - 740 * s);
  ctx.bezierCurveTo(x + 70 * s, baseY - 600 * s, x + 70 * s, baseY - 400 * s, x + 80 * s, baseY - 200 * s);
  ctx.bezierCurveTo(x + 90 * s, baseY - 60 * s, x + 130 * s, baseY - 20 * s, x + 190 * s, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 4 * s;
  for (let i = 0; i < 6; i++) {
    const bx = x - 50 * s + i * 22 * s;
    ctx.beginPath();
    ctx.moveTo(bx, baseY - 30 * s);
    ctx.bezierCurveTo(bx - 10 * s, baseY - 250 * s, bx + 15 * s, baseY - 450 * s, bx + 5 * s, baseY - 650 * s);
    ctx.stroke();
  }
  // canopy clusters
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = rnd(i + 21) * Math.PI * 2;
    const d = Math.sqrt(rnd(i + 31));
    const px = cx + Math.cos(a) * d * 470 * s + Math.sin(t * 0.8 + i) * 4 * s;
    const py = cy + Math.sin(a) * d * 210 * s + Math.cos(t * 0.6 + i) * 3 * s;
    const r = (115 + rnd(i + 41) * 105) * s;
    const g = ctx.createRadialGradient(px - r * 0.35, py - r * 0.45, r * 0.1, px, py, r);
    g.addColorStop(0, p.canopyLight);
    g.addColorStop(0.7, p.canopy);
    g.addColorStop(1, mix(p.canopy, "#000000", 0.3));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    // leaf texture: small leaf shapes, lit on the upper-left, dark on the lower-right
    for (let k = 0; k < 34; k++) {
      const la = rnd(i * 97 + k) * Math.PI * 2;
      const ld = Math.sqrt(rnd(i * 53 + k * 7)) * r * 0.95;
      const lx = px + Math.cos(la) * ld;
      const ly = py + Math.sin(la) * ld;
      const lit = (px - lx) / r + (py - ly) / r;
      ctx.fillStyle = lit > 0.3 ? rgba(p.canopyLight, 0.55) : lit < -0.5 ? "rgba(0,0,0,0.22)" : rgba(p.canopy, 0.6);
      ctx.beginPath();
      ctx.ellipse(lx, ly, 15 * s, 7 * s, la + Math.sin(t * 0.9 + k) * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // scalloped leafy edge so the canopy never looks like plain circles
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const ex = cx + Math.cos(a) * 560 * s + Math.sin(t * 0.8 + i) * 3 * s;
    const ey = cy + Math.sin(a) * 270 * s;
    ctx.fillStyle = rgba(mix(p.canopy, "#000000", 0.15), 0.9);
    ctx.beginPath();
    ctx.ellipse(ex, ey, 26 * s, 12 * s, a, 0, Math.PI * 2);
    ctx.fill();
  }
}

function platform(ctx: Ctx, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = "#8f8a80";
  ctx.beginPath();
  ctx.moveTo(-300, 0);
  ctx.lineTo(300, 0);
  ctx.lineTo(260, -70);
  ctx.lineTo(-260, -70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#b9b2a4";
  ctx.fillRect(-262, -82, 524, 16);
  ctx.fillStyle = "#9c2f25";
  ctx.fillRect(-220, -92, 440, 14);
  ctx.restore();
}

export function diyaLamp(ctx: Ctx, x: number, y: number, s: number, t: number, seed: number) {
  const fl = 1 + noise(t * 9, seed) * 0.12 + Math.sin(t * 23 + seed) * 0.04;
  glow(ctx, x, y - 30 * s, 160 * s * fl, "#ffae42", 0.35);
  glow(ctx, x, y - 30 * s, 50 * s * fl, "#ffe08a", 0.6);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // bowl
  const bg = ctx.createLinearGradient(0, -10, 0, 22);
  bg.addColorStop(0, "#c46a3a");
  bg.addColorStop(1, "#6e3218");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-34, -8);
  ctx.quadraticCurveTo(-30, 22, 0, 22);
  ctx.quadraticCurveTo(30, 22, 38, -8);
  ctx.lineTo(48, -14);
  ctx.quadraticCurveTo(10, -2, -34, -8);
  ctx.fill();
  ctx.fillStyle = "#3a1b0c";
  ellipse(ctx, 2, -9, 34, 6);
  ctx.fill();
  // flame
  const sway = noise(t * 4, seed + 3) * 4;
  const hgt = 34 * fl;
  const fg = ctx.createLinearGradient(0, -hgt - 12, 0, -8);
  fg.addColorStop(0, "rgba(255,120,30,0)");
  fg.addColorStop(0.3, "#ff8c1a");
  fg.addColorStop(0.75, "#ffd65c");
  fg.addColorStop(1, "#fff6d0");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(40, -14);
  ctx.bezierCurveTo(28, -24, 34 + sway, -hgt, 40 + sway * 1.5, -hgt - 14);
  ctx.bezierCurveTo(46 + sway, -hgt, 54, -24, 40, -14);
  ctx.fill();
  ctx.restore();
}

function fireflies(ctx: Ctx, t: number, n: number, x0: number, y0: number, w: number, h: number, seed: number, color = "#d9ff7a") {
  for (let i = 0; i < n; i++) {
    const k = i + seed * 100;
    const x = x0 + rnd(k) * w + noise(t * 0.4 + k, 1) * 60;
    const y = y0 + rnd(k + 9) * h + noise(t * 0.35 + k, 2) * 50;
    const a = 0.4 + 0.6 * Math.max(0, Math.sin(t * (1 + rnd(k + 4)) + k));
    glow(ctx, x, y, 22, color, 0.55 * a);
    ctx.fillStyle = `rgba(255,255,220,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function godRays(ctx: Ctx, x: number, y: number, t: number, color: string, alpha: number, n = 7, len = 2200) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const a = Math.PI * 0.5 + (i / (n - 1) - 0.5) * 1.2 + Math.sin(t * 0.2 + i) * 0.03;
    const w = 0.035 + rnd(i + 70) * 0.05;
    const al = alpha * (0.5 + 0.5 * Math.sin(t * 0.5 + i * 1.7));
    const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.addColorStop(0, rgba(color, al));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a - w) * len, y + Math.sin(a - w) * len);
    ctx.lineTo(x + Math.cos(a + w) * len, y + Math.sin(a + w) * len);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function bokeh(ctx: Ctx, t: number, n: number, colors: string[], seed: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const k = i + seed * 50;
    const x = rnd(k) * (W + 400) - 200 + Math.sin(t * 0.2 + k) * 30;
    const y = rnd(k + 5) * (H + 200) - 100 + Math.cos(t * 0.15 + k) * 30;
    const r = 30 + rnd(k + 8) * 90;
    glow(ctx, x, y, r, colors[i % colors.length], 0.12 + rnd(k + 2) * 0.12);
  }
  ctx.restore();
}

function clouds(ctx: Ctx, t: number, y: number, color: string, alpha: number, seed: number, n = 6) {
  ctx.fillStyle = rgba(color, alpha);
  for (let i = 0; i < n; i++) {
    const k = i + seed * 30;
    const span = W + 900;
    const x = ((rnd(k) * span + t * (12 + rnd(k + 1) * 18)) % span) - 450;
    const cy = y + (rnd(k + 2) - 0.5) * 300;
    const s = 0.8 + rnd(k + 3) * 0.9;
    for (let j = 0; j < 5; j++) {
      ellipse(ctx, x + (j - 2) * 70 * s, cy - Math.sin((j / 4) * Math.PI) * 40 * s, 90 * s, 50 * s);
      ctx.fill();
    }
  }
}

function guruState(f: FrameInfo, gesture: Gesture, extra: Partial<Parameters<typeof drawGuru>[4]> = {}) {
  return {
    t: f.t,
    mouth: f.mouth,
    blink: f.blink,
    gesture,
    gestureAmt: clamp((f.lt - 0.25) / 0.7),
    emphasis: f.emphasis,
    look: noise(f.t * 0.3, 4) * 0.6,
    ...extra,
  };
}

/* ------------------------------- scenes ------------------------------ */

function ashram(ctx: Ctx, f: FrameInfo, cam: Cam, mood: number, opts: { sun?: boolean; rain?: boolean } = {}) {
  const p = pal(mood);
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    sky(ctx, p, 1350);
    if (opts.rain) {
      ctx.fillStyle = "rgba(20,24,40,0.55)";
      ctx.fillRect(-500, -500, W + 1000, 2000);
    }
    stars(ctx, t, 170, opts.rain ? 0 : 1 - mood);
    if (!opts.rain && mood < 0.5) moon(ctx, 820, 430, 62, 1 - mood * 2);
    if (opts.sun) {
      const sy = lerp(1260, 1080, easeOut(f.u));
      glow(ctx, 760, sy, 700, "#ffcf7a", 0.45);
      glow(ctx, 760, sy, 160, "#fff1c4", 0.9);
      ctx.fillStyle = "#fff4d6";
      ctx.beginPath();
      ctx.arc(760, sy, 70, 0, Math.PI * 2);
      ctx.fill();
      godRays(ctx, 760, sy, t, "#ffd89a", 0.16, 9);
    } else if (!opts.rain) godRays(ctx, 820, 430, t, "#b8c6ff", 0.06, 7);
    if (opts.rain) clouds(ctx, t, 300, "#3a3f58", 0.85, 3, 8);
  });
  layer(ctx, cam, 0.25, () => {
    hills(ctx, 1200, 90, p.hillFar, 1.3);
    for (let i = 0; i < 9; i++) smallTree(ctx, -200 + i * 170 + rnd(i) * 60, 1215 + rnd(i + 3) * 30, 0.9, mix(p.hillFar, "#000000", 0.2), mix(p.hillFar, "#000000", 0.4));
  });
  layer(ctx, cam, 0.5, () => {
    hills(ctx, 1320, 60, p.hillNear, 4.1);
    for (let i = 0; i < 8; i++) smallTree(ctx, -150 + i * 200 + rnd(i + 9) * 80, 1335, 1.25, mix(p.canopy, p.hillNear, 0.4), p.trunk);
  });
  layer(ctx, cam, 1, () => {
    ground(ctx, 1400, p, t);
    banyan(ctx, 300, 1450, 1.05, t, p);
    platform(ctx, 320, 1505, 0.95);
    drawGuru(ctx, 320, 1418, 0.88, guruState(f, f.scene.gesture === "heart" ? "explain" : f.scene.gesture));
    const discs: [number, number, number, string][] = [
      [650, 1600, 0.74, "#d98b2b"],
      [830, 1640, 0.74, "#b5652a"],
      [995, 1612, 0.7, "#e0a03a"],
    ];
    discs.forEach(([x, y, s, robe], i) =>
      drawDisciple(ctx, x, y, s, { t, robe, skin: "#b9805a", view: "side", seed: i + 1, light: 0.6 })
    );
    diyaLamp(ctx, 520, 1600, 1, t, 1);
    diyaLamp(ctx, 900, 1745, 1.1, t, 2);
    if (!opts.rain) fireflies(ctx, t, 16, -100, 900, W + 200, 800, 1);
  });
  if (opts.rain) rain(ctx, t);
  layer(ctx, cam, 1.3, () => {
    ctx.fillStyle = mix(p.groundBot, "#000000", 0.4);
    for (let i = 0; i < 14; i++) {
      const x = -200 + i * 110;
      const h = 90 + rnd(i + 60) * 110;
      ctx.beginPath();
      ctx.moveTo(x - 40, H + 120);
      ctx.quadraticCurveTo(x + Math.sin(t + i) * 10, H + 100 - h, x + 40, H + 120);
      ctx.fill();
    }
  });
}

function rain(ctx: Ctx, t: number) {
  ctx.strokeStyle = "rgba(190,210,255,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 220; i++) {
    const x = rnd(i + 3) * (W + 200) - 100;
    const y = ((rnd(i + 7) * (H + 200) + t * (1400 + rnd(i) * 600)) % (H + 200)) - 100;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 12, y + 46);
  }
  ctx.stroke();
}

function bgNight(ctx: Ctx, top: string, bottom: string) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(-500, -500, W + 1000, H + 1000);
}

function guruClose(ctx: Ctx, f: FrameInfo, cam: Cam) {
  layer(ctx, cam, 0.1, () => {
    bgNight(ctx, "#0a0b22", "#1d1534");
    bokeh(ctx, f.t, 22, ["#ffb347", "#6fd38a", "#8ea6ff"], 2);
    ctx.strokeStyle = "rgba(40,28,20,0.7)";
    ctx.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      ctx.lineWidth = 6 + rnd(i) * 10;
      const x = rnd(i + 3) * (W + 200) - 100;
      ctx.beginPath();
      ctx.moveTo(x, -100);
      ctx.quadraticCurveTo(x + Math.sin(f.t * 0.5 + i) * 20, H / 2, x + 10, H + 100);
      ctx.stroke();
    }
  });
  layer(ctx, cam, 1, () => {
    glow(ctx, 540, 900, 520, "#ffcf8a", 0.28 + f.emphasis * 0.1);
    const g: Gesture = f.scene.gesture === "heart" || f.scene.gesture === "point" ? "heart" : "mudra";
    drawGuru(ctx, 540, 2085, 2.7, guruState(f, g));
  });
}

function gestureScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const map: Record<Gesture, Gesture> = {
    explain: "explain",
    point: "point",
    offer: "bless",
    mudra: "point",
    heart: "explain",
    bless: "bless",
    open: "explain",
  };
  layer(ctx, cam, 0.1, () => {
    bgNight(ctx, "#120c26", "#2a1838");
    bokeh(ctx, f.t, 18, ["#ffcf7a", "#ff9f5a"], 5);
    godRays(ctx, 1000, -100, f.t, "#ffd28a", 0.1, 8);
  });
  layer(ctx, cam, 1, () => {
    const g = map[f.scene.gesture];
    const hx = 330 + (g === "point" ? 185 : 235) * 2.25;
    const hy = 2050 - (g === "point" ? 545 : 440) * 2.25;
    const amt = clamp((f.lt - 0.25) / 0.7);
    glow(ctx, hx, hy, 300 * amt, "#ffe1a0", 0.35 + f.emphasis * 0.2);
    drawGuru(ctx, 330, 2050, 2.25, guruState(f, g));
    // sparkles drifting from the hand
    for (let i = 0; i < 26; i++) {
      const k = i * 7.3;
      const life = (f.lt * 0.35 + rnd(k)) % 1;
      const x = hx + Math.cos(k) * 220 * life + noise(f.t + k, 3) * 20;
      const y = hy - 300 * life + Math.sin(k) * 80 * life;
      glow(ctx, x, y, 14, "#fff2c0", (1 - life) * amt * 0.9);
    }
  });
}

function disciplesScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const p = pal(0);
  layer(ctx, cam, 0.1, () => {
    sky(ctx, p, 1300);
    stars(ctx, f.t, 90, 0.8, 900);
    moon(ctx, 860, 360, 46);
  });
  layer(ctx, cam, 0.4, () => {
    hills(ctx, 1260, 70, p.hillNear, 2.2);
    ctx.fillStyle = rgba(p.canopy, 0.95);
    for (let i = 0; i < 10; i++) {
      ellipse(ctx, -100 + i * 140, 160 + rnd(i) * 120, 200, 140);
      ctx.fill();
    }
  });
  layer(ctx, cam, 1, () => {
    ground(ctx, 1380, p, f.t);
    const robes = ["#d98b2b", "#b5652a", "#e0a03a"];
    const pos: [number, number, number][] = [
      [250, 1700, 1.15],
      [560, 1650, 1.28],
      [860, 1710, 1.15],
    ];
    pos.forEach(([x, y, s], i) =>
      drawDisciple(ctx, x, y, s, { t: f.t, robe: robes[i], skin: "#b9805a", view: "front", seed: i, light: 0.8 })
    );
    diyaLamp(ctx, 400, 1790, 1.4, f.t, 4);
    diyaLamp(ctx, 720, 1810, 1.4, f.t, 5);
    fireflies(ctx, f.t, 12, -50, 900, W + 100, 700, 3);
  });
  layer(ctx, cam, 1.35, () => {
    masterBack(ctx, 60, 1920, 1.25, f.t);
  });
}

/** Over-the-shoulder back view of the master (wine robe, bald head, white side hair). */
function masterBack(ctx: Ctx, x: number, y: number, s: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const breathe = Math.sin(t * 1.6) * 3;
  // robe / shoulders
  const rg = ctx.createLinearGradient(-260, -380, 260, 0);
  rg.addColorStop(0, "#a3404d");
  rg.addColorStop(0.55, "#7a2633");
  rg.addColorStop(1, "#4a141e");
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.moveTo(-300, 40);
  ctx.bezierCurveTo(-300, -200, -230, -330 + breathe, -90, -360 + breathe);
  ctx.lineTo(90, -360 + breathe);
  ctx.bezierCurveTo(230, -330 + breathe, 300, -200, 300, 40);
  ctx.closePath();
  ctx.fill();
  // folds
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.lineWidth = 6;
  for (const fx of [-150, -40, 70, 170]) {
    ctx.beginPath();
    ctx.moveTo(fx, -300 + breathe);
    ctx.quadraticCurveTo(fx + 20, -140, fx - 10, 40);
    ctx.stroke();
  }
  // warm rim light from the diyas
  ctx.strokeStyle = "rgba(255,190,120,0.45)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(90, -360 + breathe);
  ctx.bezierCurveTo(230, -330 + breathe, 300, -200, 300, 40);
  ctx.stroke();
  // neck
  ctx.fillStyle = "#8f5a3b";
  ctx.fillRect(-42, -420 + breathe, 84, 80);
  // white hair falling at the back / sides
  ctx.fillStyle = "#e9e6e0";
  ctx.beginPath();
  ctx.ellipse(0, -400 + breathe, 108, 60, 0, 0, Math.PI * 2);
  ctx.fill();
  // bald head (back view)
  const hg = ctx.createRadialGradient(40, -560 + breathe, 10, 0, -500 + breathe, 120);
  hg.addColorStop(0, "#f0c8a2");
  hg.addColorStop(0.5, "#c8916b");
  hg.addColorStop(1, "#7a4a30");
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(0, -500 + breathe, 100, 118, 0, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.fillStyle = "#a86f4c";
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sx * 98, -490 + breathe, 16, 30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // white side hair strands over the ears
  ctx.strokeStyle = "rgba(245,243,238,0.95)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const sx = i < 7 ? -1 : 1;
    const k = (i % 7) / 6;
    ctx.beginPath();
    ctx.moveTo(sx * (70 + k * 20), -470 + k * 10 + breathe);
    ctx.quadraticCurveTo(sx * (100 + k * 10), -430 + breathe, sx * (80 + k * 14), -385 + breathe);
    ctx.stroke();
  }
  // warm rim on the head
  ctx.strokeStyle = "rgba(255,200,140,0.5)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, -500 + breathe, 100, 118, 0, -1.2, 0.6);
  ctx.stroke();
  ctx.restore();
}

function cosmos(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    bgNight(ctx, "#02030b", "#0c0630");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const neb: [number, number, number, string][] = [
      [300, 600, 520, "#5b2bd1"],
      [820, 900, 600, "#1e6fd6"],
      [500, 1400, 560, "#c2368f"],
      [760, 380, 380, "#13b5a0"],
    ];
    neb.forEach(([x, y, r, c], i) => glow(ctx, x + Math.sin(t * 0.1 + i) * 40, y + Math.cos(t * 0.12 + i) * 40, r, c, 0.35));
    ctx.restore();
  });
  // warp starfield
  ctx.save();
  for (let i = 0; i < 260; i++) {
    const z = (rnd(i) + t * 0.06) % 1;
    const a = rnd(i + 300) * Math.PI * 2;
    const d = z * z * 1300 + 20;
    const x = W / 2 + Math.cos(a) * d;
    const y = H / 2 - 120 + Math.sin(a) * d;
    const r = 0.5 + z * 3.2;
    ctx.fillStyle = `rgba(230,240,255,${0.2 + z * 0.8})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  layer(ctx, cam, 1, () => {
    const cx = 540;
    const cy = 1000;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 5; k++) {
      const ph = (f.lt * 0.3 + k / 5) % 1;
      ctx.strokeStyle = `rgba(150,215,255,${(1 - ph) * 0.45})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 120 + ph * 760, 0, Math.PI * 2);
      ctx.stroke();
    }
    glow(ctx, cx, cy, 420, "#7fd1ff", 0.35 + f.emphasis * 0.15);
    ctx.restore();
    drawGuru(ctx, cx, cy + 260, 0.72, guruState(f, "mudra"));
  });
}

function river(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const hy = 880;
  const center = (y: number) => 540 + Math.sin(y * 0.0035 + 1.2) * 220 * ((y - hy) / 1000);
  const width = (y: number) => 10 + (y - hy) * 0.85;
  layer(ctx, cam, 0.05, () => {
    const g = ctx.createLinearGradient(0, -200, 0, hy);
    g.addColorStop(0, "#1a1240");
    g.addColorStop(0.6, "#7a3d7a");
    g.addColorStop(1, "#f6935f");
    ctx.fillStyle = g;
    ctx.fillRect(-500, -500, W + 1000, hy + 500);
    stars(ctx, t, 60, 0.5, 500);
    glow(ctx, 600, hy - 40, 420, "#ffc38a", 0.5);
  });
  layer(ctx, cam, 0.3, () => {
    hills(ctx, hy + 10, 120, "#3d2a5c", 7);
    hills(ctx, hy + 30, 60, "#2b2347", 3);
  });
  layer(ctx, cam, 1, () => {
    ctx.fillStyle = "#1f2d22";
    ctx.fillRect(-500, hy, W + 1000, H);
    // river body
    ctx.beginPath();
    for (let y = hy; y <= H + 200; y += 20) ctx.lineTo(center(y) - width(y) / 2, y);
    for (let y = H + 200; y >= hy; y -= 20) ctx.lineTo(center(y) + width(y) / 2, y);
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, hy, 0, H);
    wg.addColorStop(0, "#ffc08a");
    wg.addColorStop(0.35, "#8a5a9a");
    wg.addColorStop(1, "#16305a");
    ctx.fillStyle = wg;
    ctx.fill();
    // flowing streaks toward camera
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(255,230,200,0.45)";
    ctx.lineCap = "round";
    for (let i = 0; i < 70; i++) {
      const ph = (rnd(i) + t * 0.12) % 1;
      const y = hy + ph * ph * (H - hy + 200);
      const off = (rnd(i + 5) - 0.5) * width(y) * 0.9;
      const x = center(y) + off;
      const len = 8 + ph * 70;
      ctx.lineWidth = 1 + ph * 4;
      ctx.beginPath();
      ctx.moveTo(x - len / 2, y);
      ctx.lineTo(x + len / 2, y);
      ctx.stroke();
    }
    ctx.restore();
    // banks
    for (let i = 0; i < 12; i++) {
      const y = hy + 40 + ((i * 137) % 900);
      const side = i % 2 ? 1 : -1;
      const x = center(y) + side * (width(y) / 2 + 60 + rnd(i) * 120);
      smallTree(ctx, x, y, 0.6 + ((y - hy) / 900) * 1.6, "#1b3a2a", "#2a1c14");
    }
    // floating diya drifting downstream
    const fy = lerp(hy + 120, 1750, easeOut(f.u));
    const fs = 0.6 + ((fy - hy) / 900) * 1.6;
    diyaLamp(ctx, center(fy) + Math.sin(t) * 20, fy, fs, t, 9);
  });
}

function lotus(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    bgNight(ctx, "#020c14", "#0b3a44");
    glow(ctx, 540, 380, 380, "#bfe8ff", 0.18);
  });
  layer(ctx, cam, 0.6, () => {
    // ripples
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 9; i++) {
      const ph = (t * 0.25 + rnd(i)) % 1;
      const x = rnd(i + 2) * W;
      const y = 900 + rnd(i + 4) * 900;
      ctx.strokeStyle = `rgba(180,240,255,${(1 - ph) * 0.35})`;
      ellipse(ctx, x, y, 40 + ph * 240, (40 + ph * 240) * 0.28);
      ctx.stroke();
    }
    // lily pads
    for (let i = 0; i < 8; i++) {
      const x = rnd(i + 30) * W;
      const y = 1000 + rnd(i + 31) * 850;
      const s = 0.6 + ((y - 1000) / 850) * 0.9;
      ctx.fillStyle = "#1f6b4a";
      ctx.beginPath();
      ctx.ellipse(x, y, 110 * s, 34 * s, 0, 0.15, Math.PI * 2 - 0.15);
      ctx.lineTo(x, y);
      ctx.fill();
    }
  });
  layer(ctx, cam, 1, () => {
    const cx = 540;
    const cy = 1250;
    const bloom = easeOut(clamp(f.u * 1.35));
    glow(ctx, cx, cy - 60, 420, "#ff9fd0", 0.25 + bloom * 0.3);
    ctx.fillStyle = "#1f6b4a";
    ellipse(ctx, cx, cy + 40, 260, 70);
    ctx.fill();
    const petal = (a: number, len: number, w: number, c1: string, c2: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.strokeStyle = "rgba(160,40,90,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-w, -len * 0.35, -w * 0.6, -len * 0.85, 0, -len);
      ctx.bezierCurveTo(w * 0.6, -len * 0.85, w, -len * 0.35, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    const layers = [
      { n: 9, len: 300, w: 95, spread: lerp(0.5, 2.9, bloom), c1: "#f7b6d2", c2: "#e2558f" },
      { n: 7, len: 250, w: 85, spread: lerp(0.35, 2.0, bloom), c1: "#ffe0ee", c2: "#f07aa8" },
      { n: 5, len: 190, w: 70, spread: lerp(0.2, 1.1, bloom), c1: "#fff3f8", c2: "#f7a0c2" },
    ];
    for (const L of layers)
      for (let i = 0; i < L.n; i++) petal((i / (L.n - 1) - 0.5) * L.spread, L.len, L.w, L.c1, L.c2);
    if (bloom > 0.4) {
      glow(ctx, cx, cy - 60, 120, "#ffe27a", (bloom - 0.4) * 1.4);
    }
    for (let i = 0; i < 24; i++) {
      const life = (f.lt * 0.3 + rnd(i)) % 1;
      glow(ctx, cx + (rnd(i + 2) - 0.5) * 500, cy - life * 900, 12, "#ffe9a8", (1 - life) * bloom);
    }
  });
}

function cage(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const brk = smooth((f.u - 0.38) / 0.25);
  layer(ctx, cam, 0.05, () => {
    const g = ctx.createRadialGradient(540, 900, 50, 540, 1000, 1200);
    g.addColorStop(0, "#2e2244");
    g.addColorStop(1, "#05040a");
    ctx.fillStyle = g;
    ctx.fillRect(-500, -500, W + 1000, H + 1000);
    godRays(ctx, 540, -200, t, "#ffe3a8", 0.06 + brk * 0.15, 9);
  });
  layer(ctx, cam, 1, () => {
    const cx = 540;
    const top = 760;
    const base = 1300;
    const rx = 200;
    glow(ctx, cx, 1060, 500, "#ffd27a", 0.12 + brk * 0.5);
    ctx.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const th = (i / 14) * Math.PI * 2;
      const bx = Math.cos(th) * rx;
      const front = Math.sin(th) > 0;
      const out = brk * (260 + rnd(i) * 200);
      const fall = brk * brk * (400 + rnd(i + 1) * 300);
      ctx.save();
      ctx.translate(cx + bx + Math.sign(bx || 1) * out, fall);
      ctx.rotate(brk * (rnd(i + 2) - 0.5) * 1.6);
      ctx.strokeStyle = rgba(front ? "#f2c35c" : "#9c7a2e", 1 - brk * 0.85);
      ctx.lineWidth = front ? 9 : 6;
      ctx.beginPath();
      ctx.moveTo(0, base);
      ctx.lineTo(0, top);
      ctx.quadraticCurveTo(-bx * 0.1, top - 120, -bx, top - 130);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = rgba("#f2c35c", 1 - brk * 0.6);
    ctx.lineWidth = 14;
    ellipse(ctx, cx, base, rx, 46);
    ctx.stroke();
    ctx.lineWidth = 8;
    ellipse(ctx, cx, top, rx, 40);
    ctx.globalAlpha = 1 - brk;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // the bird
    const fly = clamp((f.u - 0.5) / 0.5);
    const bx = cx + Math.sin(fly * 3) * 140 * fly;
    const by = lerp(1120 + Math.sin(t * 3) * 6, 220, easeOut(fly));
    const flap = Math.sin(t * (fly > 0 ? 18 : 4)) * (fly > 0 ? 1 : 0.25);
    for (let i = 0; i < 14 && fly > 0; i++) {
      const k = i / 14;
      glow(ctx, lerp(bx, cx, k * 0.4), by + k * 260 * fly, 16 * (1 - k), "#fff2c0", (1 - k) * 0.8);
    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = "#fbfaf6";
    ellipse(ctx, 0, 0, 46, 26);
    ctx.fill();
    ellipse(ctx, -44, -12, 18, 16);
    ctx.fill();
    ctx.fillStyle = "#f2a33a";
    ctx.beginPath();
    ctx.moveTo(-60, -12);
    ctx.lineTo(-76, -6);
    ctx.lineTo(-60, -4);
    ctx.fill();
    ctx.fillStyle = "#e9e6dd";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-10, -6);
      ctx.quadraticCurveTo(20, -60 * flap * side - 20, 50, -90 * flap * side - 10);
      ctx.quadraticCurveTo(40, -10, 24, 4);
      ctx.fill();
    }
    ctx.restore();
  });
}

function mirror(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    bgNight(ctx, "#0d0820", "#251536");
    bokeh(ctx, t, 16, ["#ffb347", "#c48bff"], 7);
  });
  layer(ctx, cam, 1, () => {
    const cx = 540;
    const cy = 1000;
    const rx = 300;
    const ry = 420;
    ctx.save();
    ellipse(ctx, cx, cy, rx, ry);
    ctx.clip();
    const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    g.addColorStop(0, "#1b2a5a");
    g.addColorStop(1, "#4a2d6a");
    ctx.fillStyle = g;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    stars(ctx, t, 80, 0.9, 1400);
    const wave = 1 + Math.sin(t * 2) * 0.015;
    ctx.globalAlpha = 0.85;
    drawGuru(ctx, cx, cy + 420, 1.05 * wave, guruState(f, "heart"));
    ctx.globalAlpha = 1;
    for (let k = 0; k < 4; k++) {
      const ph = (f.lt * 0.35 + k / 4) % 1;
      ctx.strokeStyle = `rgba(220,235,255,${(1 - ph) * 0.35})`;
      ctx.lineWidth = 3;
      ellipse(ctx, cx, cy, ph * rx * 1.4, ph * ry * 1.4);
      ctx.stroke();
    }
    // moving shine
    const sx = lerp(cx - rx * 2, cx + rx * 2, (f.lt * 0.3) % 1);
    ctx.globalCompositeOperation = "lighter";
    const sg = ctx.createLinearGradient(sx - 80, 0, sx + 80, 0);
    sg.addColorStop(0, "rgba(255,255,255,0)");
    sg.addColorStop(0.5, "rgba(255,255,255,0.22)");
    sg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    ctx.restore();
    // ornate frame
    const fg = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    fg.addColorStop(0, "#ffe08a");
    fg.addColorStop(0.5, "#b8862e");
    fg.addColorStop(1, "#ffd36a");
    ctx.strokeStyle = fg;
    ctx.lineWidth = 34;
    ellipse(ctx, cx, cy, rx + 14, ry + 14);
    ctx.stroke();
    ctx.fillStyle = "#ffe7a0";
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ellipse(ctx, cx + Math.cos(a) * (rx + 40), cy + Math.sin(a) * (ry + 40), 9, 9);
      ctx.fill();
    }
    glow(ctx, cx, cy - ry - 40, 60, "#ffe7a0", 0.5);
  });
}

function diyaScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    bgNight(ctx, "#070403", "#1a0d06");
    bokeh(ctx, t, 20, ["#ff9f43", "#ffcf6a", "#ff6b3a"], 11);
  });
  layer(ctx, cam, 1, () => {
    const x = 540;
    const y = 1350;
    glow(ctx, x + 120, y - 120, 900, "#ff9a3a", 0.25 + f.emphasis * 0.1);
    // smoke wisps
    ctx.strokeStyle = "rgba(200,190,180,0.12)";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const sx = x + 128;
      for (let i = 0; i < 30; i++) {
        const yy = y - 220 - i * 22;
        const xx = sx + noise(i * 0.25 - t * 0.8 + k * 10, k) * (20 + i * 3);
        if (i === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    diyaLamp(ctx, x, y, 3.2, t, 13);
    for (let i = 0; i < 20; i++) {
      const life = (f.lt * 0.4 + rnd(i + 3)) % 1;
      glow(ctx, x + 128 + noise(t + i, 5) * 160 * life, y - 160 - life * 900, 8, "#ffd27a", (1 - life) * 0.9);
    }
  });
}

function thief(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const p = pal(0);
  layer(ctx, cam, 0.05, () => {
    sky(ctx, p, 1300);
    stars(ctx, t, 140, 1);
    moon(ctx, 250, 420, 80);
  });
  layer(ctx, cam, 0.3, () => hills(ctx, 1230, 80, p.hillFar, 9));
  layer(ctx, cam, 0.6, () => {
    for (let i = 0; i < 6; i++) {
      const x = -150 + i * 260;
      const y = 1370;
      ctx.fillStyle = "#1e1a2c";
      ctx.fillRect(x - 90, y - 140, 180, 140);
      ctx.fillStyle = "#2a2238";
      ctx.beginPath();
      ctx.moveTo(x - 120, y - 135);
      ctx.lineTo(x, y - 240);
      ctx.lineTo(x + 120, y - 135);
      ctx.fill();
      if (i % 2 === 0) {
        ctx.fillStyle = `rgba(255,190,90,${0.7 + noise(t * 3 + i) * 0.2})`;
        ctx.fillRect(x - 25, y - 100, 50, 45);
        glow(ctx, x, y - 78, 80, "#ffb347", 0.35);
      }
    }
  });
  layer(ctx, cam, 1, () => {
    ground(ctx, 1380, p, t);
    smallTree(ctx, 900, 1520, 3.2, p.canopy, p.trunk);
    const x = lerp(1250, 380, f.u);
    drawThief(ctx, x, 1700, 1.05, t, f.u > 0.75 ? -1 : 0);
    fireflies(ctx, t, 8, 0, 1000, W, 600, 6);
  });
}

function moonScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const p = pal(0);
  const my = lerp(1200, 680, easeOut(f.u));
  layer(ctx, cam, 0.05, () => {
    sky(ctx, p, 1300);
    stars(ctx, t, 200, 1);
    moon(ctx, 540, my, 190);
    clouds(ctx, t, 900, "#2b2d5a", 0.75, 2, 5);
  });
  layer(ctx, cam, 0.4, () => {
    hills(ctx, 1270, 110, "#141633", 5);
  });
  layer(ctx, cam, 0.8, () => {
    const lg = ctx.createLinearGradient(0, 1290, 0, H);
    lg.addColorStop(0, "#2a2d62");
    lg.addColorStop(1, "#090b1f");
    ctx.fillStyle = lg;
    ctx.fillRect(-500, 1290, W + 1000, H);
    for (let i = 0; i < 40; i++) {
      const y = 1300 + i * 16;
      const w = 30 + i * 6 + noise(t * 2 + i) * 20;
      ctx.fillStyle = `rgba(255,245,220,${0.5 - i * 0.011})`;
      ctx.fillRect(540 - w / 2 + noise(t + i, 2) * 14, y, w, 4);
    }
    // meditating sage silhouette on a rock
    ctx.fillStyle = "#07081a";
    ellipse(ctx, 230, 1400, 200, 60);
    ctx.fill();
    drawGuru(ctx, 230, 1360, 0.42, guruState(f, "mudra", { silhouette: true }));
  });
}

/* ---------------------------- story scenes ---------------------------- */

function warmSky(ctx: Ctx, top: string, mid: string, bottom: string, horizon = 1250) {
  const g = ctx.createLinearGradient(0, -300, 0, horizon);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(-500, -500, W + 1000, horizon + 900);
}

function sun(ctx: Ctx, x: number, y: number, r: number, color = "#ffd28a") {
  glow(ctx, x, y, r * 6, color, 0.35);
  glow(ctx, x, y, r * 2, "#fff1cf", 0.55);
  ctx.fillStyle = "#fff3d8";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function flock(ctx: Ctx, t: number, n: number, cx: number, cy: number, spread: number, size: number, color: string, seed = 0) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const k = i + seed * 20;
    const x = cx + (rnd(k) - 0.5) * spread + Math.sin(t * 0.6 + k) * 20;
    const y = cy + (rnd(k + 3) - 0.5) * spread * 0.45 + Math.cos(t * 0.8 + k) * 12;
    const s = size * (0.6 + rnd(k + 5) * 0.6);
    const flap = Math.sin(t * 9 + k * 2) * 0.6;
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.beginPath();
    ctx.moveTo(x - s, y - s * 0.3 * flap - s * 0.2);
    ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.45 * flap, x, y);
    ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.45 * flap, x + s, y - s * 0.3 * flap - s * 0.2);
    ctx.stroke();
  }
}

function mist(ctx: Ctx, t: number, y: number, color: string, alpha: number, seed: number) {
  for (let i = 0; i < 6; i++) {
    const k = i + seed * 10;
    const x = ((rnd(k) * (W + 800) + t * (10 + rnd(k + 1) * 14)) % (W + 800)) - 400;
    glow(ctx, x, y + (rnd(k + 2) - 0.5) * 120, 380, color, alpha);
  }
}

function walkScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#2c3a6b", "#e8956a", "#ffd9a0", 1150);
    sun(ctx, 760, 1000, 70);
    flock(ctx, t, 5, 330, 520, 300, 26, "rgba(40,30,40,0.7)", 2);
  });
  layer(ctx, cam, 0.3, () => {
    hills(ctx, 1150, 110, "#8a6a86", 3);
    hills(ctx, 1230, 70, "#5b5a6e", 8);
  });
  layer(ctx, cam, 1, () => {
    const g = ctx.createLinearGradient(0, 1250, 0, H);
    g.addColorStop(0, "#6f7a45");
    g.addColorStop(1, "#2f3a1c");
    ctx.fillStyle = g;
    ctx.fillRect(-500, 1250, W + 1000, H);
    // winding path
    ctx.fillStyle = "#c9a774";
    ctx.beginPath();
    ctx.moveTo(500, 1250);
    ctx.quadraticCurveTo(300, 1500, 120, H + 200);
    ctx.lineTo(980, H + 200);
    ctx.quadraticCurveTo(700, 1500, 580, 1250);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 6; i++) smallTree(ctx, i % 2 ? 960 + rnd(i) * 80 : 40 + rnd(i) * 80, 1300 + i * 90, 1.4 + i * 0.25, "#2c5a35", "#3a2618");
    const walkX = lerp(260, 560, f.u);
    drawPerson(ctx, walkX + 170, 1640, 1.0, { t, robe: "#efe6d3", skin: "#c68a5f", head: "sage", walk: true, seed: 1 });
    drawPerson(ctx, walkX, 1700, 0.95, { t, robe: "#d98b2b", head: "bald", walk: true, seed: 2 });
    drawPerson(ctx, walkX - 160, 1760, 0.95, { t, robe: "#b5652a", head: "bald", walk: true, seed: 3 });
  });
}

function oceanScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const hy = 1000;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#1d2350", "#c86a7a", "#ffc58a", hy);
    sun(ctx, 540, hy - 60, 90);
  });
  layer(ctx, cam, 1, () => {
    const g = ctx.createLinearGradient(0, hy, 0, H);
    g.addColorStop(0, "#f1a46f");
    g.addColorStop(0.3, "#3d4a7a");
    g.addColorStop(1, "#0b1530");
    ctx.fillStyle = g;
    ctx.fillRect(-500, hy, W + 1000, H);
    // sun path on water
    for (let i = 0; i < 40; i++) {
      const y = hy + 10 + i * 22;
      const w = 60 + i * 9 + noise(t * 2 + i) * 30;
      ctx.fillStyle = `rgba(255,220,170,${0.55 - i * 0.012})`;
      ctx.fillRect(540 - w / 2 + noise(t + i, 3) * 20, y, w, 5);
    }
    // wave bands
    for (let b = 0; b < 9; b++) {
      const y0 = hy + 60 + b * b * 13;
      ctx.strokeStyle = `rgba(200,220,255,${0.12 + b * 0.03})`;
      ctx.lineWidth = 2 + b * 0.8;
      ctx.beginPath();
      for (let x = -400; x <= W + 400; x += 20) {
        const y = y0 + Math.sin(x * (0.01 - b * 0.0007) + t * (1 + b * 0.15) + b) * (4 + b * 2);
        if (x === -400) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // the drop merging into the ocean
    const p = (f.lt * 0.45) % 1;
    const dropY = lerp(300, 1350, Math.min(1, p * 1.6));
    if (p < 0.62) {
      ctx.fillStyle = "rgba(220,240,255,0.95)";
      ctx.beginPath();
      ctx.moveTo(540, dropY - 40);
      ctx.quadraticCurveTo(565, dropY, 540, dropY + 14);
      ctx.quadraticCurveTo(515, dropY, 540, dropY - 40);
      ctx.fill();
      glow(ctx, 540, dropY, 40, "#dff3ff", 0.6);
    } else {
      const r = (p - 0.62) / 0.38;
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = `rgba(230,245,255,${(1 - r) * (0.7 - k * 0.2)})`;
        ctx.lineWidth = 3;
        ellipse(ctx, 540, 1350, (r * 300 + k * 40), (r * 300 + k * 40) * 0.25);
        ctx.stroke();
      }
    }
  });
}

function seedScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const grow = easeOut(clamp(f.u * 1.15));
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#3a5a8a", "#9cc7d8", "#f7e3b0", 1200);
    sun(ctx, 820, 420, 70, "#ffe2a0");
    godRays(ctx, 820, 420, t, "#fff0c8", 0.1, 8);
  });
  layer(ctx, cam, 1, () => {
    // soil cross-section
    ctx.fillStyle = "#5a3d22";
    ctx.fillRect(-500, 1250, W + 1000, H);
    ctx.fillStyle = "#3f2a16";
    for (let i = 0; i < 40; i++) {
      ellipse(ctx, rnd(i) * W, 1300 + rnd(i + 1) * 600, 6 + rnd(i + 2) * 10, 4 + rnd(i + 3) * 6);
      ctx.fill();
    }
    ctx.fillStyle = "#6a8a3a";
    ctx.fillRect(-500, 1236, W + 1000, 22);
    // roots
    ctx.strokeStyle = "#e8d3a8";
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(540, 1300);
      ctx.quadraticCurveTo(540 + (i - 2.5) * 50 * grow, 1360 + 60 * grow, 540 + (i - 2.5) * 90 * grow, 1300 + 260 * grow);
      ctx.stroke();
    }
    // seed
    ctx.fillStyle = "#8a5a2b";
    ellipse(ctx, 540, 1300, 30, 20);
    ctx.fill();
    // stem + leaves → tree
    const h = grow * 900;
    ctx.strokeStyle = grow > 0.6 ? "#5a3d22" : "#4f8a3a";
    ctx.lineWidth = 6 + grow * 34;
    ctx.beginPath();
    ctx.moveTo(540, 1290);
    ctx.quadraticCurveTo(540 + Math.sin(t) * 10, 1290 - h * 0.5, 540, 1290 - h);
    ctx.stroke();
    const leaves = Math.floor(grow * 16);
    for (let i = 0; i < leaves; i++) {
      const ly = 1290 - h * (0.35 + (i / 16) * 0.65);
      const side = i % 2 ? 1 : -1;
      const len = 40 + grow * 160 * (1 - i / 22);
      ctx.fillStyle = i % 3 ? "#5fa046" : "#78b85a";
      ctx.save();
      ctx.translate(540, ly);
      ctx.rotate(side * (0.9 + Math.sin(t * 1.5 + i) * 0.08));
      ctx.beginPath();
      ctx.ellipse(0, -len / 2, len * 0.22, len / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (grow > 0.7) {
      const a = (grow - 0.7) / 0.3;
      for (let i = 0; i < 9; i++) {
        const ang = rnd(i) * Math.PI * 2;
        glow(ctx, 540 + Math.cos(ang) * 200 * a, 1290 - h - 40 + Math.sin(ang) * 120 * a, 130 * a, "#6fbf55", 0.5);
      }
    }
  });
}

function birdsScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#f4e8d4", "#efd2a8", "#e9b67e", 1300);
    sun(ctx, 640, 900, 170, "#e8a35a");
  });
  layer(ctx, cam, 0.3, () => {
    hills(ctx, 1250, 160, "#b89a86", 2);
    mist(ctx, t, 1200, "#f4e8d4", 0.35, 1);
  });
  layer(ctx, cam, 0.6, () => {
    hills(ctx, 1380, 120, "#7d6a64", 5);
    mist(ctx, t, 1350, "#f1dfc4", 0.3, 2);
    hills(ctx, 1520, 80, "#4a3f40", 9);
  });
  layer(ctx, cam, 1, () => {
    const x = lerp(100, 900, f.u);
    flock(ctx, t, 9, x, lerp(900, 600, f.u), 420, 46, "rgba(40,28,26,0.85)", 4);
    flock(ctx, t, 5, x - 300, lerp(1000, 760, f.u), 260, 30, "rgba(40,28,26,0.6)", 7);
  });
}

function mountainScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#2f2a3a", "#a7826a", "#f0d5a8", 1150);
    sun(ctx, 540, 760, 150, "#f2b46a");
    flock(ctx, t, 5, 800, 420, 260, 24, "rgba(30,24,30,0.7)", 9);
  });
  layer(ctx, cam, 0.25, () => {
    hills(ctx, 1150, 220, "#8f7a78", 6);
    mist(ctx, t, 1150, "#f0d5a8", 0.4, 3);
  });
  layer(ctx, cam, 0.55, () => {
    hills(ctx, 1320, 170, "#5c4c50", 11);
    mist(ctx, t, 1320, "#e8c9a0", 0.35, 5);
  });
  layer(ctx, cam, 1, () => {
    // peak with the meditating master
    ctx.fillStyle = "#2a2226";
    ctx.beginPath();
    ctx.moveTo(-300, H + 200);
    ctx.lineTo(380, 1360);
    ctx.lineTo(560, 1300);
    ctx.lineTo(720, 1380);
    ctx.lineTo(1400, H + 200);
    ctx.closePath();
    ctx.fill();
    glow(ctx, 540, 1150, 260, "#ffd7a0", 0.35 + f.emphasis * 0.15);
    drawGuru(ctx, 540, 1312, 0.48, guruState(f, "mudra"));
    mist(ctx, t, 1600, "#d9b98f", 0.3, 8);
  });
}

function kingScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.1, () => {
    bgNight(ctx, "#2a0f14", "#4a1c1c");
    for (let i = 0; i < 6; i++) {
      const x = -100 + i * 260;
      const g = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
      g.addColorStop(0, "#6e4a2a");
      g.addColorStop(0.5, "#c9a15a");
      g.addColorStop(1, "#6e4a2a");
      ctx.fillStyle = g;
      ctx.fillRect(x - 40, 200, 80, 1300);
      diyaLamp(ctx, x, 700, 1.4, t, i + 20);
    }
  });
  layer(ctx, cam, 1, () => {
    ctx.fillStyle = "#3a1a14";
    ctx.fillRect(-500, 1480, W + 1000, H);
    // carpet
    ctx.fillStyle = "#9c1f2a";
    ctx.beginPath();
    ctx.moveTo(420, 1480);
    ctx.lineTo(660, 1480);
    ctx.lineTo(900, H + 100);
    ctx.lineTo(180, H + 100);
    ctx.closePath();
    ctx.fill();
    // throne
    ctx.fillStyle = "#d9a83a";
    ctx.beginPath();
    ctx.moveTo(380, 1500);
    ctx.lineTo(380, 980);
    ctx.quadraticCurveTo(540, 860, 700, 980);
    ctx.lineTo(700, 1500);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7a1420";
    ctx.fillRect(420, 1040, 240, 420);
    glow(ctx, 540, 1000, 300, "#ffd27a", 0.25);
    drawPerson(ctx, 540, 1560, 1.15, { t, robe: "#5b2a86", skin: "#c68a5f", head: "crown", seed: 4, arms: "folded" });
    // courtiers bowing
    drawPerson(ctx, 190, 1700, 0.9, { t, robe: "#2f6a5a", head: "turban", seed: 5, facing: 1, arms: "reach" });
    drawPerson(ctx, 900, 1720, 0.9, { t, robe: "#8a4a2a", head: "turban", seed: 6, facing: -1, arms: "reach" });
  });
}

function villageScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#4a6ea8", "#f2b27a", "#ffd9a0", 1200);
    sun(ctx, 200, 820, 70);
  });
  layer(ctx, cam, 0.35, () => hills(ctx, 1200, 90, "#7a8a5a", 4));
  layer(ctx, cam, 1, () => {
    ctx.fillStyle = "#b08a5a";
    ctx.fillRect(-500, 1300, W + 1000, H);
    const hut = (x: number, y: number, s: number, wall: string) => {
      ctx.fillStyle = wall;
      ctx.fillRect(x - 110 * s, y - 150 * s, 220 * s, 150 * s);
      ctx.fillStyle = "#7a5230";
      ctx.beginPath();
      ctx.moveTo(x - 140 * s, y - 140 * s);
      ctx.lineTo(x, y - 260 * s);
      ctx.lineTo(x + 140 * s, y - 140 * s);
      ctx.fill();
      ctx.fillStyle = "#3a2618";
      ctx.fillRect(x - 25 * s, y - 90 * s, 50 * s, 90 * s);
    };
    hut(120, 1320, 1.1, "#e8cfa0");
    hut(940, 1330, 1.2, "#e0c090");
    // market stall
    ctx.fillStyle = "#c2412d";
    ctx.beginPath();
    ctx.moveTo(380, 1230);
    ctx.lineTo(700, 1230);
    ctx.lineTo(740, 1300);
    ctx.lineTo(340, 1300);
    ctx.fill();
    ctx.fillStyle = "#6b4a2a";
    ctx.fillRect(360, 1300, 10, 140);
    ctx.fillRect(710, 1300, 10, 140);
    ctx.fillStyle = "#e8a33a";
    for (let i = 0; i < 6; i++) ellipse(ctx, 420 + i * 50, 1420, 22, 18), ctx.fill();
    const walkers: [number, string, PersonHead, 1 | -1][] = [
      [((t * 60) % 1500) - 200, "#3f6aa8", "turban", 1],
      [1300 - ((t * 50 + 400) % 1500), "#c2412d", "veil", -1],
      [((t * 40 + 700) % 1500) - 200, "#6a8a3a", "hair", 1],
    ];
    walkers.forEach(([x, robe, head, facing], i) =>
      drawPerson(ctx, x, 1640 + i * 70, 0.95 + i * 0.08, { t, robe, head, walk: true, facing, seed: i + 7 })
    );
  });
}
type PersonHead = "bald" | "hair" | "turban" | "crown" | "veil" | "sage";

function womanScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const p = pal(0);
  layer(ctx, cam, 0.05, () => {
    sky(ctx, p, 1300);
    stars(ctx, t, 150, 1);
    moon(ctx, 820, 420, 60);
  });
  layer(ctx, cam, 0.4, () => {
    hills(ctx, 1290, 70, p.hillNear, 2);
    banyan(ctx, 150, 1420, 0.7, t, p);
  });
  layer(ctx, cam, 1, () => {
    ground(ctx, 1400, p, t);
    const x = lerp(820, 520, f.u);
    drawPerson(ctx, x, 1720, 1.15, { t, robe: "#1f7a7a", skin: "#c48a5f", head: "veil", walk: f.u < 0.95, facing: -1, seed: 3, arms: "reach", light: 0.8 });
    diyaLamp(ctx, x - 150, 1440, 1.2, t, 30);
    fireflies(ctx, t, 14, 0, 900, W, 800, 9);
  });
}

function childScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  layer(ctx, cam, 0.05, () => {
    warmSky(ctx, "#5a8ad0", "#ffd08a", "#ffe8b8", 1250);
    sun(ctx, 860, 700, 80);
    clouds(ctx, t, 400, "#ffffff", 0.6, 4, 4);
  });
  layer(ctx, cam, 0.4, () => hills(ctx, 1260, 80, "#8ab060", 6));
  layer(ctx, cam, 1, () => {
    const g = ctx.createLinearGradient(0, 1300, 0, H);
    g.addColorStop(0, "#9cc768");
    g.addColorStop(1, "#4f7a35");
    ctx.fillStyle = g;
    ctx.fillRect(-500, 1300, W + 1000, H);
    // kite
    const kx = 640 + Math.sin(t * 0.8) * 80;
    const ky = 520 + Math.cos(t * 1.1) * 50;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(kx, ky + 60);
    ctx.quadraticCurveTo(500, 1100, 420, 1440);
    ctx.stroke();
    ctx.fillStyle = "#e8434a";
    ctx.beginPath();
    ctx.moveTo(kx, ky - 70);
    ctx.lineTo(kx + 55, ky);
    ctx.lineTo(kx, ky + 60);
    ctx.lineTo(kx - 55, ky);
    ctx.closePath();
    ctx.fill();
    drawChild(ctx, 400, 1700, 1.6, t, 1);
    drawChild(ctx, 720, 1760, 1.5, t + 0.7, 2);
    for (let i = 0; i < 10; i++) glow(ctx, rnd(i) * W, 1400 + rnd(i + 1) * 400, 14, "#fff7c0", 0.5 + 0.4 * Math.sin(t * 2 + i));
  });
}

function loveScene(ctx: Ctx, f: FrameInfo, cam: Cam) {
  const t = f.t;
  const p = pal(0.15);
  layer(ctx, cam, 0.05, () => {
    sky(ctx, p, 1300);
    stars(ctx, t, 140, 0.9);
    moon(ctx, 540, 520, 120);
  });
  layer(ctx, cam, 0.4, () => hills(ctx, 1300, 80, "#1b2238", 3));
  layer(ctx, cam, 1, () => {
    ctx.fillStyle = "#121628";
    ctx.fillRect(-500, 1380, W + 1000, H);
    // silhouettes sitting close
    ctx.fillStyle = "#0a0b16";
    for (const [x, s] of [
      [470, 1],
      [610, 0.95],
    ] as const) {
      ellipse(ctx, x, 1290 - 40 * s, 36 * s, 40 * s);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 60 * s, 1400);
      ctx.quadraticCurveTo(x - 50 * s, 1300, x, 1290);
      ctx.quadraticCurveTo(x + 50 * s, 1300, x + 60 * s, 1400);
      ctx.fill();
    }
    for (let i = 0; i < 12; i++) {
      const life = (f.lt * 0.25 + rnd(i)) % 1;
      const x = 540 + (rnd(i + 3) - 0.5) * 500 + Math.sin(t + i) * 30;
      heart(ctx, x, 1250 - life * 900, 40 + rnd(i) * 40, "#ff7aa0", (1 - life) * 0.8);
    }
    glow(ctx, 540, 1250, 260, "#ff9ab8", 0.25);
  });
}

export function drawSceneKind(ctx: Ctx, kind: SceneKind, f: FrameInfo, cam: Cam) {
  switch (kind) {
    case "walk":
      return walkScene(ctx, f, cam);
    case "ocean":
      return oceanScene(ctx, f, cam);
    case "seed":
      return seedScene(ctx, f, cam);
    case "birds":
      return birdsScene(ctx, f, cam);
    case "mountain":
      return mountainScene(ctx, f, cam);
    case "king":
      return kingScene(ctx, f, cam);
    case "village":
      return villageScene(ctx, f, cam);
    case "woman":
      return womanScene(ctx, f, cam);
    case "child":
      return childScene(ctx, f, cam);
    case "love":
      return loveScene(ctx, f, cam);
    case "wide":
      return ashram(ctx, f, cam, 0);
    case "sunrise":
      return ashram(ctx, f, cam, clamp(0.4 + f.u * 0.8), { sun: true });
    case "rain":
      return ashram(ctx, f, cam, 0.15, { rain: true });
    case "guru":
      return guruClose(ctx, f, cam);
    case "gesture":
      return gestureScene(ctx, f, cam);
    case "disciples":
      return disciplesScene(ctx, f, cam);
    case "cosmos":
      return cosmos(ctx, f, cam);
    case "river":
      return river(ctx, f, cam);
    case "lotus":
      return lotus(ctx, f, cam);
    case "cage":
      return cage(ctx, f, cam);
    case "mirror":
      return mirror(ctx, f, cam);
    case "diya":
      return diyaScene(ctx, f, cam);
    case "thief":
      return thief(ctx, f, cam);
    case "moon":
      return moonScene(ctx, f, cam);
  }
}
