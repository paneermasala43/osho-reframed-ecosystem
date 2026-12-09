import type { Gesture } from "../types";
import { clamp, Ctx, easeInOut, ellipse, glow, lerp, noise, OUTLINE, rgba } from "./util";

/* ------------------------------------------------------------------ */
/*  Original sage character: "Acharya" — silver flowing beard, bald   */
/*  crown with white side hair, heavy serene eyelids, cream robe with */
/*  terracotta shawl. Designed as an original cartoon persona.        */
/* ------------------------------------------------------------------ */

const SKIN = "#c8916b";
const SKIN_LIGHT = "#f0c8a2";
const SKIN_DARK = "#8f5a3b";
const ROBE = "#7a2633";
const ROBE_LIGHT = "#a3404d";
const ROBE_SHADE = "#4a141e";
const INNER = "#efe4cf";
const GOLD = "#d9a441";
const BEARD = "#f7f5f0";
const BEARD_SHADE = "#bdb8b0";

export interface GuruState {
  t: number;
  mouth: number; // 0..1
  blink: boolean;
  gesture: Gesture;
  gestureAmt: number; // 0..1 how far into the gesture pose
  emphasis: number; // 0..1 audio loudness
  look?: number; // -1..1 horizontal gaze
  silhouette?: boolean;
}

type P = [number, number];
const POSES: Record<Gesture, { L: P; R: P; Lh: HandShape; Rh: HandShape }> = {
  mudra: { L: [-200, -78], R: [200, -78], Lh: "mudra", Rh: "mudra" },
  explain: { L: [-200, -78], R: [235, -440], Lh: "mudra", Rh: "open" },
  point: { L: [-200, -78], R: [185, -545], Lh: "mudra", Rh: "point" },
  offer: { L: [-215, -265], R: [215, -265], Lh: "open", Rh: "open" },
  heart: { L: [-200, -78], R: [40, -285], Lh: "mudra", Rh: "flat" },
  bless: { L: [-200, -78], R: [195, -395], Lh: "mudra", Rh: "bless" },
  open: { L: [-262, -330], R: [262, -330], Lh: "open", Rh: "open" },
};
type HandShape = "mudra" | "open" | "point" | "flat" | "bless";

function ik(sx: number, sy: number, tx: number, ty: number, l1: number, l2: number, bend: number) {
  const dx = tx - sx;
  const dy = ty - sy;
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.5);
  const a = Math.atan2(dy, dx);
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const ang = a + bend * Math.acos(c);
  return {
    ex: sx + Math.cos(ang) * l1,
    ey: sy + Math.sin(ang) * l1,
    hx: sx + Math.cos(a) * d,
    hy: sy + Math.sin(a) * d,
  };
}

/**
 * Anatomical cartoon hand: palm + four two-segment fingers + thumb.
 * Local space: wrist at (0, 26), fingers point toward -y.
 */
function hand(ctx: Ctx, x: number, y: number, shape: HandShape, side: number, angle: number, sil: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const fill = sil ? "#0b0a12" : SKIN;
  const shadeC = sil ? "#0b0a12" : SKIN_DARK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // finger = base segment + tip segment, drawn as thick strokes so joints stay round
  const finger = (fx: number, len: number, spread: number, curl: number, w: number) => {
    const a1 = -Math.PI / 2 + spread;
    const l1 = len * 0.55;
    const l2 = len * 0.45;
    const jx = fx + Math.cos(a1) * l1;
    const jy = -22 + Math.sin(a1) * l1;
    const a2 = a1 + curl * side;
    const tx = jx + Math.cos(a2) * l2;
    const ty = jy + Math.sin(a2) * l2;
    ctx.strokeStyle = sil ? "#0b0a12" : "rgba(60,30,18,0.55)";
    ctx.lineWidth = w + 4;
    ctx.beginPath();
    ctx.moveTo(fx, -16);
    ctx.lineTo(jx, jy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = w;
    ctx.stroke();
    if (!sil) {
      ctx.fillStyle = "rgba(255,225,200,0.55)";
      ellipse(ctx, tx - Math.cos(a2) * 3, ty - Math.sin(a2) * 3, w * 0.28, w * 0.36, a2 + Math.PI / 2);
      ctx.fill();
    }
  };
  const xs = [-16, -5.5, 5.5, 16].map((v) => v * side);
  const lens = [34, 38, 36, 29];
  const thumb = (spread: number, len: number, curl = 0) => {
    const bx = -22 * side;
    const by = 4;
    const a = -Math.PI / 2 - (0.9 + spread) * side;
    const jx = bx + Math.cos(a) * len * 0.55;
    const jy = by + Math.sin(a) * len * 0.55;
    const a2 = a + curl * side;
    const tx = jx + Math.cos(a2) * len * 0.45;
    const ty = jy + Math.sin(a2) * len * 0.45;
    ctx.strokeStyle = sil ? "#0b0a12" : "rgba(60,30,18,0.55)";
    ctx.lineWidth = 19;
    ctx.beginPath();
    ctx.moveTo(bx * 0.6, 10);
    ctx.lineTo(jx, jy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 15;
    ctx.stroke();
  };

  // palm (drawn first so fingers overlap its top edge)
  const palm = () => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = sil ? "#0b0a12" : "rgba(60,30,18,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-23, -20);
    ctx.quadraticCurveTo(0, -27, 23, -20);
    ctx.quadraticCurveTo(27, 6, 18, 26);
    ctx.lineTo(-18, 26);
    ctx.quadraticCurveTo(-27, 6, -23, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!sil) {
      ctx.strokeStyle = rgba(shadeC, 0.55);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-14 * side, -4);
      ctx.quadraticCurveTo(0, 4, 14 * side, -8);
      ctx.moveTo(-10 * side, 8);
      ctx.quadraticCurveTo(2 * side, 12, 12 * side, 4);
      ctx.stroke();
    }
  };

  if (shape === "open") {
    palm();
    xs.forEach((fx, i) => finger(fx, lens[i], (i - 1.5) * 0.16 * side, 0.05, 13));
    thumb(0.25, 30);
  } else if (shape === "bless" || shape === "flat") {
    palm();
    xs.forEach((fx, i) => finger(fx * 0.92, lens[i], (i - 1.5) * 0.03 * side, 0, 13));
    thumb(0.05, 28, 0.3);
  } else if (shape === "point") {
    palm();
    finger(xs[0], 44, 0.02 * side, 0, 13);
    for (let i = 1; i < 4; i++) finger(xs[i], 22, 0, 2.2, 13);
    thumb(-0.2, 24, 1.2);
  } else {
    // gyan mudra: index tip meets thumb tip in a ring, other three extended and relaxed
    palm();
    for (let i = 1; i < 4; i++) finger(xs[i], lens[i] - 2, (i - 1.5) * 0.12 * side, 0.18, 13);
    finger(xs[0], 26, -0.55 * side, -1.5, 13);
    thumb(-0.5, 24, 0.9);
    if (!sil) {
      ctx.strokeStyle = rgba(shadeC, 0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-24 * side, -28, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function arm(ctx: Ctx, sx: number, sy: number, tx: number, ty: number, bend: number, sil: boolean) {
  const j = ik(sx, sy, tx, ty, 132, 122, bend);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // outline
  ctx.strokeStyle = sil ? "#0b0a12" : "rgba(30,18,12,0.5)";
  ctx.lineWidth = 66;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(j.ex, j.ey);
  ctx.lineTo(j.hx, j.hy);
  ctx.stroke();
  ctx.strokeStyle = sil ? "#0b0a12" : ROBE;
  ctx.lineWidth = 60;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(j.ex, j.ey);
  ctx.stroke();
  ctx.lineWidth = 50;
  ctx.beginPath();
  ctx.moveTo(j.ex, j.ey);
  ctx.lineTo(j.hx, j.hy);
  ctx.stroke();
  if (!sil) {
    // sleeve cuff
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 8;
    const a = Math.atan2(j.hy - j.ey, j.hx - j.ex);
    const cx = j.hx - Math.cos(a) * 22;
    const cy = j.hy - Math.sin(a) * 22;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a + Math.PI / 2) * 26, cy + Math.sin(a + Math.PI / 2) * 26);
    ctx.lineTo(cx - Math.cos(a + Math.PI / 2) * 26, cy - Math.sin(a + Math.PI / 2) * 26);
    ctx.stroke();
  }
  return { ...j, angle: Math.atan2(j.hy - j.ey, j.hx - j.ex) + Math.PI / 2 };
}

/**
 * Draw the sage seated cross-legged. (x,y) = base centre on the ground.
 * At s = 1 the figure is ~590 px tall.
 */
export function drawGuru(ctx: Ctx, x: number, y: number, s: number, st: GuruState) {
  const sil = !!st.silhouette;
  const breathe = Math.sin(st.t * 1.6) * 3;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ellipse(ctx, 0, 6, 300, 34);
  ctx.fill();

  // crossed legs
  const legG = ctx.createLinearGradient(0, -130, 0, 10);
  legG.addColorStop(0, sil ? "#0b0a12" : ROBE_LIGHT);
  legG.addColorStop(1, sil ? "#0b0a12" : ROBE_SHADE);
  ctx.fillStyle = legG;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-270, -10);
  ctx.bezierCurveTo(-290, -110, -150, -150, 0, -135);
  ctx.bezierCurveTo(150, -150, 290, -110, 270, -10);
  ctx.bezierCurveTo(200, 18, -200, 18, -270, -10);
  ctx.fill();
  ctx.stroke();
  if (!sil) {
    ctx.strokeStyle = rgba(ROBE_SHADE, 0.75);
    ctx.lineWidth = 4;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 70, -120);
      ctx.quadraticCurveTo(i * 80 + 20, -60, i * 90, -14);
      ctx.stroke();
    }
  }

  // torso
  ctx.save();
  ctx.translate(0, breathe * 0.4);
  const bodyG = ctx.createLinearGradient(-200, -340, 200, -80);
  bodyG.addColorStop(0, sil ? "#0b0a12" : ROBE_LIGHT);
  bodyG.addColorStop(1, sil ? "#0b0a12" : ROBE_SHADE);
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.moveTo(-150, -340);
  ctx.bezierCurveTo(-200, -300, -225, -190, -225, -95);
  ctx.lineTo(225, -95);
  ctx.bezierCurveTo(225, -190, 200, -300, 150, -340);
  ctx.bezierCurveTo(80, -372, -80, -372, -150, -340);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  if (!sil) {
    // cream inner garment in the V-neck
    ctx.fillStyle = INNER;
    ctx.beginPath();
    ctx.moveTo(-70, -350);
    ctx.lineTo(0, -170);
    ctx.lineTo(70, -350);
    ctx.closePath();
    ctx.fill();
    // robe lapels with gold embroidered edge
    for (const sx of [-1, 1]) {
      ctx.fillStyle = sx < 0 ? ROBE_LIGHT : ROBE;
      ctx.beginPath();
      ctx.moveTo(sx * 70, -352);
      ctx.lineTo(0, -168);
      ctx.lineTo(sx * 40, -150);
      ctx.bezierCurveTo(sx * 90, -230, sx * 120, -300, sx * 150, -340);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(sx * 70, -352);
      ctx.lineTo(0, -168);
      ctx.stroke();
      ctx.strokeStyle = rgba(GOLD, 0.55);
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(sx * 82, -350);
      ctx.lineTo(sx * 10, -178);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // soft vertical folds
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const fx = -190 + i * 76;
      const fg = ctx.createLinearGradient(fx - 14, 0, fx + 14, 0);
      fg.addColorStop(0, "rgba(0,0,0,0)");
      fg.addColorStop(0.5, "rgba(20,0,6,0.28)");
      fg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.strokeStyle = fg;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(fx + 10, -300 + Math.abs(i - 2.5) * 12);
      ctx.quadraticCurveTo(fx - 6, -200, fx + 4, -100);
      ctx.stroke();
    }
    // shoulder sheen (warm key light from the lamp, cool rim from the moon)
    glow(ctx, -120, -320, 90, "#ffcf9a", 0.16);
    ctx.strokeStyle = "rgba(170,190,255,0.35)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(150, -340);
    ctx.bezierCurveTo(200, -300, 225, -190, 225, -100);
    ctx.stroke();
  }
  ctx.restore();

  // arms (behind beard)
  const pose = POSES[st.gesture];
  const rest = POSES.mudra;
  const g = easeInOut(clamp(st.gestureAmt));
  const wob = (k: number) => noise(st.t * 1.3 + k, k) * 10 + st.emphasis * 14 * Math.sin(st.t * 7 + k);
  const L: P = [lerp(rest.L[0], pose.L[0], g) + wob(1), lerp(rest.L[1], pose.L[1], g) + wob(2) * g];
  const R: P = [lerp(rest.R[0], pose.R[0], g) + wob(3), lerp(rest.R[1], pose.R[1], g) + wob(4) * g];
  const la = arm(ctx, -150, -318 + breathe * 0.4, L[0], L[1], 1, sil);
  const ra = arm(ctx, 150, -318 + breathe * 0.4, R[0], R[1], -1, sil);

  // head group
  ctx.save();
  const nod = noise(st.t * 0.8, 7) * 0.05 + st.emphasis * 0.025 * Math.sin(st.t * 5);
  ctx.translate(0, -415 + breathe);
  ctx.rotate(nod);
  drawHead(ctx, st, sil);
  ctx.restore();

  // hands on top
  hand(ctx, la.hx, la.hy, g > 0.5 ? pose.Lh : rest.Lh, 1, la.angle, sil);
  hand(ctx, ra.hx, ra.hy, g > 0.5 ? pose.Rh : rest.Rh, -1, ra.angle, sil);

  ctx.restore();
}

function drawHead(ctx: Ctx, st: GuruState, sil: boolean) {
  const dark = "#0b0a12";
  const jaw = st.mouth * 10;
  const sway = Math.sin(st.t * 1.1) * 4;

  if (sil) {
    ctx.fillStyle = dark;
    ellipse(ctx, 0, -16, 74, 96);
    ctx.fill();
    beardPath(ctx, jaw, sway);
    ctx.fill();
    return;
  }

  // soft white side hair from the temples down into the beard (behind the ears)
  ctx.lineCap = "round";
  for (const sx of [-1, 1]) {
    const hg2 = ctx.createLinearGradient(sx * 60, -60, sx * 100, 90);
    hg2.addColorStop(0, "#f4f2ee");
    hg2.addColorStop(1, "#cfcac2");
    ctx.fillStyle = hg2;
    ctx.beginPath();
    ctx.moveTo(sx * 58, -62);
    ctx.bezierCurveTo(sx * 92, -58, sx * 108, -10 + sway * 0.2, sx * 104, 40);
    ctx.bezierCurveTo(sx * 102, 70, sx * 92, 92, sx * 78, 100);
    ctx.lineTo(sx * 60, 40);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const k = i / 11;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(170,165,158,0.6)" : "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx * (62 + k * 8), -56 + k * 12);
      ctx.bezierCurveTo(sx * (92 + k * 8), -36 + k * 10, sx * (100 + k * 2), 20 + k * 10, sx * (82 + k * 6), 92 - k * 10);
      ctx.stroke();
    }
  }

  // ears
  for (const sx of [-1, 1]) {
    ctx.fillStyle = SKIN_DARK;
    ellipse(ctx, sx * 75, -4, 14, 26);
    ctx.fill();
    ctx.fillStyle = rgba("#5c3420", 0.6);
    ellipse(ctx, sx * 76, -2, 6, 15);
    ctx.fill();
  }

  // head: tall dome, painted with soft light
  const hg = ctx.createRadialGradient(-28, -78, 8, 0, -20, 118);
  hg.addColorStop(0, SKIN_LIGHT);
  hg.addColorStop(0.45, SKIN);
  hg.addColorStop(1, SKIN_DARK);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(-70, 20);
  ctx.bezierCurveTo(-82, -40, -74, -112, 0, -116);
  ctx.bezierCurveTo(74, -112, 82, -40, 70, 20);
  ctx.bezierCurveTo(60, 60, 30, 78, 0, 80);
  ctx.bezierCurveTo(-30, 78, -60, 60, -70, 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(60,30,18,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // shine on the bald crown + cool moon rim on the right
  ctx.fillStyle = "rgba(255,246,232,0.42)";
  ellipse(ctx, -24, -88, 30, 13, -0.35);
  ctx.fill();
  ctx.fillStyle = "rgba(255,246,232,0.7)";
  ellipse(ctx, -30, -92, 9, 4, -0.35);
  ctx.fill();
  ctx.strokeStyle = "rgba(175,195,255,0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, -104);
  ctx.bezierCurveTo(72, -84, 80, -30, 72, 14);
  ctx.stroke();
  // temple shading + forehead lines
  glow(ctx, -62, -30, 30, "#6b3f27", 0.25);
  glow(ctx, 62, -30, 30, "#6b3f27", 0.25);
  ctx.strokeStyle = "rgba(110,62,38,0.35)";
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-34 + i * 3, -66 + i * 8);
    ctx.quadraticCurveTo(0, -72 + i * 8 - st.emphasis * 3, 34 - i * 3, -66 + i * 8);
    ctx.stroke();
  }

  // eye sockets (soft depth)
  for (const sx of [-1, 1]) glow(ctx, sx * 30, -20, 28, "#5a3220", 0.32);

  // eyebrows: thick, silver, rising toward the outer ends (the master's intense look)
  const browUp = st.emphasis * 6;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const k = i / 15;
      const bx = sx * (12 + k * 46);
      const by = -40 - Math.sin(k * Math.PI * 0.85) * 12 - k * 6 - browUp;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(180,176,170,0.95)" : "rgba(246,244,240,0.95)";
      ctx.lineWidth = 3.4 - k * 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, by + 4);
      ctx.lineTo(bx + sx * 9, by - 4 - k * 3);
      ctx.stroke();
    }
  }

  // eyes: large, luminous, deep dark irises
  const open = st.blink ? 0.02 : 0.82 + st.emphasis * 0.18;
  const look = (st.look ?? 0) * 5;
  for (const sx of [-1, 1]) {
    const ex = sx * 30;
    const ey = -18;
    const rw = 19;
    const rh = 11.5 * open + 0.6;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - rw, ey);
    ctx.quadraticCurveTo(ex - rw * 0.2, ey - rh * 1.55, ex + rw, ey - 1);
    ctx.quadraticCurveTo(ex + rw * 0.1, ey + rh * 1.15, ex - rw, ey);
    ctx.closePath();
    ctx.fillStyle = "#f6efe4";
    ctx.fill();
    ctx.clip();
    const ig = ctx.createRadialGradient(ex + look, ey - 1, 1, ex + look, ey - 1, 11);
    ig.addColorStop(0, "#3a2414");
    ig.addColorStop(0.65, "#1c110a");
    ig.addColorStop(1, "#0b0705");
    ctx.fillStyle = ig;
    ellipse(ctx, ex + look, ey - 1, 10.5, 10.5);
    ctx.fill();
    ctx.fillStyle = "#050302";
    ellipse(ctx, ex + look, ey - 1, 4.6, 4.6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ellipse(ctx, ex + look + 3.8, ey - 5, 3, 3);
    ctx.fill();
    ctx.fillStyle = "rgba(255,230,190,0.6)";
    ellipse(ctx, ex + look - 3.5, ey + 3.5, 1.5, 1.5);
    ctx.fill();
    // lid shadow on the eyeball
    ctx.fillStyle = "rgba(80,40,20,0.28)";
    ctx.fillRect(ex - rw, ey - rh * 1.6, rw * 2, rh * 0.7);
    ctx.restore();
    // upper lash line + crease, lower lid
    ctx.strokeStyle = "#24140c";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(ex - rw - 1, ey + 0.5);
    ctx.quadraticCurveTo(ex - rw * 0.2, ey - rh * 1.6, ex + rw + 1, ey - 1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(90,50,30,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex - rw * 0.85, ey - 7);
    ctx.quadraticCurveTo(ex, ey - 9 - rh * 1.45, ex + rw * 0.9, ey - 8);
    ctx.stroke();
    ctx.strokeStyle = "rgba(90,50,30,0.4)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - rw * 0.8, ey + 3);
    ctx.quadraticCurveTo(ex, ey + rh * 1.2 + 2, ex + rw * 0.85, ey + 2);
    ctx.stroke();
  }

  // nose: long and strong, with bridge light and soft nostrils
  ctx.fillStyle = "rgba(255,226,196,0.45)";
  ctx.beginPath();
  ctx.moveTo(-3, -24);
  ctx.quadraticCurveTo(-6, 4, -2, 22);
  ctx.lineTo(4, 22);
  ctx.quadraticCurveTo(2, 4, 3, -24);
  ctx.fill();
  ctx.strokeStyle = "rgba(110,60,36,0.75)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-7, -22);
  ctx.quadraticCurveTo(-12, 8, -14, 22);
  ctx.quadraticCurveTo(-10, 32, 0, 31);
  ctx.quadraticCurveTo(10, 32, 14, 22);
  ctx.stroke();
  ctx.fillStyle = "rgba(70,36,22,0.6)";
  ellipse(ctx, -7, 27, 4, 2.4, 0.3);
  ctx.fill();
  ellipse(ctx, 7, 27, 4, 2.4, -0.3);
  ctx.fill();

  // cheekbones
  glow(ctx, -44, 10, 22, "#e8a07a", 0.28);
  glow(ctx, 44, 10, 22, "#e8a07a", 0.28);

  // mouth opening under the moustache
  ctx.fillStyle = "#2a100b";
  ellipse(ctx, 0, 50 + jaw * 0.5, 14 + st.mouth * 4, 2 + st.mouth * 10);
  ctx.fill();
  if (st.mouth > 0.25) {
    ctx.fillStyle = "rgba(240,230,220,0.8)";
    ellipse(ctx, 0, 44 + jaw * 0.2, 9, 2);
    ctx.fill();
  }

  // long flowing beard
  const bg = ctx.createLinearGradient(0, 20, 0, 330);
  bg.addColorStop(0, BEARD);
  bg.addColorStop(0.6, "#e8e5df");
  bg.addColorStop(1, BEARD_SHADE);
  ctx.fillStyle = bg;
  beardPath(ctx, jaw, sway);
  ctx.fill();
  // inner shadow toward the chin
  ctx.save();
  beardPath(ctx, jaw, sway);
  ctx.clip();
  glow(ctx, 0, 70 + jaw, 60, "#8f8a82", 0.35);
  glow(ctx, 60, 160, 90, "#9aa4c8", 0.18);
  // hundreds of hair strands
  for (let i = 0; i < 70; i++) {
    const u = (i / 69) * 2 - 1;
    const seed = Math.sin(i * 12.9898) * 43758.5453;
    const r = seed - Math.floor(seed);
    const x0 = u * 80;
    const len = 230 + (1 - Math.abs(u)) * 60 - r * 40;
    const sw = sway * (1 + r);
    ctx.strokeStyle = r > 0.8 ? "rgba(150,145,138,0.55)" : r > 0.4 ? "rgba(255,255,255,0.75)" : "rgba(200,196,190,0.5)";
    ctx.lineWidth = 1.2 + r * 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, 40 + jaw + Math.abs(u) * -30);
    ctx.bezierCurveTo(x0 * 1.12 + sw * 0.4, 120 + jaw, x0 * 0.95 + sw + Math.sin(i) * 8, 210 + jaw, x0 * 0.6 + sw * 1.8, 40 + len + jaw);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(120,112,104,0.35)";
  ctx.lineWidth = 2;
  beardPath(ctx, jaw, sway);
  ctx.stroke();

  // thick drooping moustache flowing into the beard
  for (const sx of [-1, 1]) {
    const mg = ctx.createLinearGradient(0, 28, sx * 60, 80);
    mg.addColorStop(0, "#ffffff");
    mg.addColorStop(1, "#d6d2cb");
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.moveTo(0, 33);
    ctx.bezierCurveTo(sx * 20, 26, sx * 44, 32, sx * 56, 74);
    ctx.bezierCurveTo(sx * 46, 66, sx * 30, 52, sx * 4, 46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(150,144,136,0.6)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(sx * (4 + i * 4), 36 + i);
      ctx.quadraticCurveTo(sx * (26 + i * 4), 40 + i * 2, sx * (44 + i * 2), 66 + i);
      ctx.stroke();
    }
  }
}

function beardPath(ctx: Ctx, jaw: number, sway: number) {
  // full, rounded, gently wavy beard reaching the chest
  ctx.beginPath();
  ctx.moveTo(-74, -6);
  ctx.bezierCurveTo(-96, 60, -102, 150, -84 + sway, 232 + jaw);
  ctx.bezierCurveTo(-72 + sway, 270 + jaw, -56 + sway, 286 + jaw, -44 + sway * 1.5, 300 + jaw);
  ctx.quadraticCurveTo(-30 + sway * 1.5, 318 + jaw, -16 + sway * 2, 312 + jaw);
  ctx.quadraticCurveTo(-6 + sway * 2, 334 + jaw, 6 + sway * 2, 330 + jaw);
  ctx.quadraticCurveTo(20 + sway * 2, 334 + jaw, 28 + sway * 1.5, 312 + jaw);
  ctx.quadraticCurveTo(44 + sway * 1.5, 314 + jaw, 52 + sway, 296 + jaw);
  ctx.bezierCurveTo(66 + sway, 282 + jaw, 80 + sway, 264 + jaw, 88 + sway, 230 + jaw);
  ctx.bezierCurveTo(104, 150, 98, 60, 74, -6);
  ctx.bezierCurveTo(64, 30, 44, 58, 24, 62 + jaw);
  ctx.quadraticCurveTo(0, 70 + jaw, -24, 62 + jaw);
  ctx.bezierCurveTo(-44, 58, -64, 30, -74, -6);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/*  Disciples                                                         */
/* ------------------------------------------------------------------ */

export interface DiscipleState {
  t: number;
  robe: string;
  skin: string;
  view: "side" | "front";
  seed: number;
  light?: number; // warm diya light on face 0..1
}

/** (x,y) base centre. At s=1 ~ 400px tall. Side view faces left. */
export function drawDisciple(ctx: Ctx, x: number, y: number, s: number, st: DiscipleState) {
  const nod = Math.max(0, Math.sin(st.t * 0.9 + st.seed * 3)) ** 8 * 0.12;
  const breathe = Math.sin(st.t * 1.4 + st.seed) * 2.5;
  const blink = (st.t * 0.27 + st.seed * 0.37) % 1 < 0.035;
  const robeDark = shade(st.robe, 0.72);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ellipse(ctx, 0, 4, 170, 22);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;

  if (st.view === "side") {
    // kneeling body facing left
    ctx.fillStyle = st.robe;
    ctx.beginPath();
    ctx.moveTo(-150, 0);
    ctx.bezierCurveTo(-160, -70, -90, -90, -60, -110);
    ctx.bezierCurveTo(-80, -190, -70, -250, -30, -275 + breathe);
    ctx.bezierCurveTo(30, -290 + breathe, 80, -250, 85, -180);
    ctx.bezierCurveTo(100, -110, 120, -40, 110, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = robeDark;
    ctx.beginPath();
    ctx.moveTo(-30, -275 + breathe);
    ctx.bezierCurveTo(10, -200, 60, -120, 110, -10);
    ctx.lineTo(85, -10);
    ctx.bezierCurveTo(40, -110, 0, -190, -40, -262 + breathe);
    ctx.fill();
    // hands in lap
    ctx.fillStyle = st.skin;
    ellipse(ctx, -95, -95, 26, 18, -0.3);
    ctx.fill();
    ctx.stroke();
    // head
    ctx.save();
    ctx.translate(-10, -320 + breathe);
    ctx.rotate(-nod);
    ctx.fillStyle = st.skin;
    ellipse(ctx, 0, 0, 52, 58);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,240,220,0.3)";
    ellipse(ctx, -8, -30, 22, 10, -0.2);
    ctx.fill();
    ctx.fillStyle = shade(st.skin, 0.8);
    ellipse(ctx, 18, 2, 10, 15);
    ctx.fill();
    // face profile details
    ctx.strokeStyle = "#2a1810";
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (blink) {
      ctx.moveTo(-36, -4);
      ctx.lineTo(-24, -4);
    } else ctx.arc(-30, -4, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-50, 4);
    ctx.lineTo(-58, 16);
    ctx.lineTo(-49, 18);
    ctx.stroke();
    if (st.light) glow(ctx, -40, 10, 70, "#ffb347", st.light * 0.35);
    ctx.restore();
  } else {
    // front view
    ctx.fillStyle = st.robe;
    ctx.beginPath();
    ctx.moveTo(-170, 0);
    ctx.bezierCurveTo(-180, -60, -140, -90, -110, -100);
    ctx.bezierCurveTo(-120, -190, -100, -250, -60, -270 + breathe);
    ctx.lineTo(60, -270 + breathe);
    ctx.bezierCurveTo(100, -250, 120, -190, 110, -100);
    ctx.bezierCurveTo(140, -90, 180, -60, 170, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = robeDark;
    ctx.beginPath();
    ctx.moveTo(-60, -270 + breathe);
    ctx.bezierCurveTo(0, -200, 60, -140, 110, -100);
    ctx.lineTo(90, -80);
    ctx.bezierCurveTo(40, -130, -20, -190, -75, -255 + breathe);
    ctx.fill();
    ctx.fillStyle = st.skin;
    ellipse(ctx, -30, -95, 30, 18);
    ctx.fill();
    ctx.stroke();
    ellipse(ctx, 30, -95, 30, 18);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(0, -322 + breathe);
    ctx.rotate(nod * 0.3);
    ctx.translate(0, nod * 30);
    ctx.fillStyle = shade(st.skin, 0.82);
    ellipse(ctx, -54, 2, 11, 17);
    ctx.fill();
    ellipse(ctx, 54, 2, 11, 17);
    ctx.fill();
    ctx.fillStyle = st.skin;
    ellipse(ctx, 0, 0, 54, 60);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,240,220,0.3)";
    ellipse(ctx, -12, -34, 22, 10, -0.2);
    ctx.fill();
    ctx.strokeStyle = "#2a1810";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      if (blink || st.seed % 2 === 0) {
        // calm closed eyes (listening deeply)
        ctx.arc(sx * 20, -2, 9, 0.15 * Math.PI, 0.85 * Math.PI);
      } else {
        ctx.arc(sx * 20, -2, 4.5, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 22, 12, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    glow(ctx, -28, 16, 16, "#e07a5f", 0.25);
    glow(ctx, 28, 16, 16, "#e07a5f", 0.25);
    if (st.light) glow(ctx, 0, 30, 90, "#ffb347", st.light * 0.3);
    ctx.restore();
  }
  ctx.restore();
}

export function shade(c: string, k: number) {
  const n = parseInt(c.replace("#", ""), 16);
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/* ------------------------------------------------------------------ */
/*  Cloaked night thief (walk cycle, facing left)                     */
/* ------------------------------------------------------------------ */
export function drawThief(ctx: Ctx, x: number, y: number, s: number, t: number, look = 0) {
  const step = t * 5;
  const bob = Math.abs(Math.sin(step)) * 8;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // long moon shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.moveTo(-40, 0);
  ctx.lineTo(260, 30);
  ctx.lineTo(260, 60);
  ctx.lineTo(40, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 3;
  // legs
  ctx.strokeStyle = "#1b1726";
  ctx.lineCap = "round";
  ctx.lineWidth = 26;
  for (const ph of [0, Math.PI]) {
    const a = Math.sin(step + ph) * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -150 - bob);
    ctx.lineTo(Math.sin(a) * 80, -70 - bob * 0.5);
    ctx.lineTo(Math.sin(a) * 110 + (a > 0 ? -10 : 0), 0);
    ctx.stroke();
  }
  // cloak body leaning forward (sneaky)
  ctx.save();
  ctx.translate(0, -bob);
  ctx.rotate(-0.15);
  const cg = ctx.createLinearGradient(-60, -380, 60, -120);
  cg.addColorStop(0, "#2d2740");
  cg.addColorStop(1, "#15121f");
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(-40, -330);
  ctx.bezierCurveTo(-90, -260, -95, -180, -70, -130);
  ctx.lineTo(80, -130);
  ctx.bezierCurveTo(95, -200, 70, -300, 30, -340);
  ctx.closePath();
  ctx.fill();
  // sack on back
  ctx.fillStyle = "#6b5236";
  ellipse(ctx, 70, -270, 55, 65, 0.3);
  ctx.fill();
  ctx.strokeStyle = "#3d2e1e";
  ctx.lineWidth = 3;
  ctx.stroke();
  // head with cloth mask
  ctx.fillStyle = "#8a5a3c";
  ellipse(ctx, -20, -385, 40, 44);
  ctx.fill();
  ctx.fillStyle = "#1f1a2c";
  ctx.beginPath();
  ctx.arc(-20, -392, 44, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  ctx.fillRect(-62, -378, 84, 26);
  ctx.fillStyle = "#fff";
  ellipse(ctx, -44 + look * 6, -392, 6, 5);
  ctx.fill();
  ctx.fillStyle = "#111";
  ellipse(ctx, -46 + look * 8, -392, 3, 3);
  ctx.fill();
  // arm reaching forward
  ctx.strokeStyle = "#221d31";
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(-30, -300);
  ctx.lineTo(-95, -250 + Math.sin(step) * 8);
  ctx.lineTo(-130, -265 + Math.sin(step) * 8);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}
