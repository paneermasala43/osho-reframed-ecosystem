import { Ctx, ellipse, glow, OUTLINE, rgba } from "./util";

export interface PersonOpts {
  t: number;
  robe: string;
  skin?: string;
  head?: "bald" | "hair" | "turban" | "crown" | "veil" | "sage";
  walk?: boolean; // walk cycle
  facing?: 1 | -1; // 1 = right, -1 = left
  seed?: number;
  arms?: "down" | "folded" | "raised" | "reach";
  light?: number;
}

function shadeHex(c: string, k: number) {
  const n = parseInt(c.replace("#", ""), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Generic standing / walking story character (side-ish 3/4 view).
 * (x,y) = feet on ground. At s = 1 the figure is ~430 px tall.
 */
export function drawPerson(ctx: Ctx, x: number, y: number, s: number, o: PersonOpts) {
  const skin = o.skin ?? "#b97f57";
  const f = o.facing ?? 1;
  const seed = o.seed ?? 0;
  const step = o.walk ? o.t * 4.2 + seed : 0;
  const bob = o.walk ? Math.abs(Math.sin(step)) * 7 : Math.sin(o.t * 1.3 + seed) * 2;
  const dark = shadeHex(o.robe, 0.7);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s * f, s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ellipse(ctx, 0, 4, 90, 14);
  ctx.fill();

  // legs
  for (const ph of [Math.PI, 0]) {
    const a = o.walk ? Math.sin(step + ph) * 0.45 : 0;
    ctx.strokeStyle = ph === Math.PI ? shadeHex(skin, 0.8) : skin;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(0, -150 - bob);
    ctx.lineTo(Math.sin(a) * 70, -6);
    ctx.stroke();
    ctx.fillStyle = "#3a2618";
    ellipse(ctx, Math.sin(a) * 70 + 10, -4, 18, 8);
    ctx.fill();
  }

  ctx.translate(0, -bob);
  // back arm
  const swing = o.walk ? Math.sin(step) * 0.5 : 0;
  const armPose = (front: boolean) => {
    const sh: [number, number] = [front ? 12 : -10, -300];
    let ex: number, ey: number, hx: number, hy: number;
    if (o.arms === "folded") {
      ex = sh[0] + 26;
      ey = sh[1] + 90;
      hx = sh[0] + (front ? -10 : 40);
      hy = sh[1] + 70;
    } else if (o.arms === "raised") {
      ex = sh[0] + 50;
      ey = sh[1] - 50;
      hx = sh[0] + 70;
      hy = sh[1] - 120;
    } else if (o.arms === "reach") {
      ex = sh[0] + 60;
      ey = sh[1] + 30;
      hx = sh[0] + 120;
      hy = sh[1] + 20;
    } else {
      const a = (front ? swing : -swing) + 0.08;
      ex = sh[0] + Math.sin(a) * 75;
      ey = sh[1] + Math.cos(a) * 75;
      hx = ex + Math.sin(a * 1.4) * 70;
      hy = ey + Math.cos(a * 1.4) * 70;
    }
    ctx.strokeStyle = front ? o.robe : dark;
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(sh[0], sh[1]);
    ctx.lineTo(ex, ey);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = skin;
    ellipse(ctx, hx, hy, 13, 14);
    ctx.fill();
  };
  armPose(false);

  // robe body
  const g = ctx.createLinearGradient(-60, -330, 60, -120);
  g.addColorStop(0, shadeHex(o.robe, 1.12));
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-40, -330);
  ctx.bezierCurveTo(-70, -260, -80, -180, -75, -110);
  ctx.lineTo(75, -110);
  ctx.bezierCurveTo(80, -190, 70, -280, 40, -332);
  ctx.quadraticCurveTo(0, -345, -40, -330);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = shadeHex(o.robe, 0.6);
  ctx.lineWidth = 3;
  for (const fx of [-30, 0, 30]) {
    ctx.beginPath();
    ctx.moveTo(fx * 0.6, -300);
    ctx.quadraticCurveTo(fx, -200, fx * 1.2, -115);
    ctx.stroke();
  }

  // head
  const hy = -375;
  if (o.head === "veil") {
    ctx.fillStyle = shadeHex(o.robe, 1.15);
    ctx.beginPath();
    ctx.moveTo(-52, -330);
    ctx.quadraticCurveTo(-60, hy - 70, 0, hy - 66);
    ctx.quadraticCurveTo(60, hy - 70, 50, -330);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = skin;
  ctx.strokeStyle = OUTLINE;
  ellipse(ctx, 0, hy, 40, 46);
  ctx.fill();
  ctx.stroke();
  // face details (profile toward +x)
  ctx.fillStyle = "#24140c";
  ellipse(ctx, 20, hy - 6, 4.5, 5.5);
  ctx.fill();
  ctx.strokeStyle = shadeHex(skin, 0.7);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(38, hy - 4);
  ctx.lineTo(46, hy + 10);
  ctx.lineTo(38, hy + 12);
  ctx.moveTo(22, hy + 24);
  ctx.quadraticCurveTo(30, hy + 28, 34, hy + 22);
  ctx.stroke();

  if (o.head === "hair") {
    ctx.fillStyle = "#1d130d";
    ctx.beginPath();
    ctx.arc(-4, hy - 8, 42, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
  } else if (o.head === "turban") {
    ctx.fillStyle = o.robe === "#d8a03a" ? "#c2412d" : "#d8a03a";
    ellipse(ctx, -2, hy - 32, 46, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.moveTo(-40, hy - 30);
    ctx.quadraticCurveTo(0, hy - 50, 42, hy - 26);
    ctx.stroke();
  } else if (o.head === "crown") {
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.moveTo(-34, hy - 30);
    for (let i = 0; i <= 4; i++) ctx.lineTo(-34 + i * 17, hy - (i % 2 ? 56 : 74));
    ctx.lineTo(34, hy - 30);
    ctx.closePath();
    ctx.fill();
    glow(ctx, 0, hy - 60, 30, "#ffe08a", 0.5);
    ctx.fillStyle = "#c0392b";
    ellipse(ctx, 0, hy - 44, 5, 5);
    ctx.fill();
    // royal moustache
    ctx.strokeStyle = "#1d130d";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(20, hy + 16);
    ctx.quadraticCurveTo(34, hy + 10, 44, hy + 18);
    ctx.stroke();
  } else if (o.head === "veil") {
    ctx.fillStyle = shadeHex(o.robe, 1.15);
    ctx.beginPath();
    ctx.arc(-6, hy - 4, 46, Math.PI * 0.75, Math.PI * 1.9);
    ctx.quadraticCurveTo(-30, hy - 10, -50, hy + 40);
    ctx.fill();
  } else if (o.head === "sage") {
    ctx.fillStyle = "#f2efe9";
    ctx.beginPath();
    ctx.moveTo(-20, hy + 10);
    ctx.quadraticCurveTo(10, hy + 120, 30, hy + 95);
    ctx.quadraticCurveTo(46, hy + 50, 40, hy + 14);
    ctx.quadraticCurveTo(10, hy + 30, -20, hy + 10);
    ctx.fill();
    ctx.fillStyle = "#e9e5dc";
    ellipse(ctx, -34, hy + 4, 12, 22);
    ctx.fill();
  } else {
    ctx.fillStyle = "rgba(255,240,220,0.3)";
    ellipse(ctx, -8, hy - 26, 18, 8, -0.2);
    ctx.fill();
  }
  if (o.light) glow(ctx, 20, hy, 80, "#ffb347", o.light * 0.3);

  armPose(true);
  ctx.restore();
}

/** Small child figure (scaled person with bigger head proportions). */
export function drawChild(ctx: Ctx, x: number, y: number, s: number, t: number, seed = 0) {
  const jump = Math.max(0, Math.sin(t * 4 + seed)) * 40;
  drawPerson(ctx, x, y - jump * s, s * 0.62, {
    t,
    robe: seed % 2 ? "#3f8fd2" : "#e8634a",
    head: "hair",
    walk: true,
    seed,
    arms: jump > 20 ? "raised" : "down",
  });
}

export function heart(ctx: Ctx, x: number, y: number, size: number, color: string, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.moveTo(0, 30);
  ctx.bezierCurveTo(-60, -10, -50, -70, 0, -40);
  ctx.bezierCurveTo(50, -70, 60, -10, 0, 30);
  ctx.fill();
  ctx.restore();
}
