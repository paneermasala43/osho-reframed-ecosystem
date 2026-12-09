"use client";

/** Watermark settings persisted in localStorage (per browser). */
const KEY_USER = "ore.username";
const KEY_LOGO = "ore.logo"; // data URL of the custom logo (resized to 320px)
export const DEFAULT_USERNAME = "osho.reframed";
export const DEFAULT_LOGO = "/brand/dp.png";

export function getUsername(): string {
  try {
    return localStorage.getItem(KEY_USER) ?? DEFAULT_USERNAME;
  } catch {
    return DEFAULT_USERNAME;
  }
}

export function setUsername(v: string) {
  try {
    localStorage.setItem(KEY_USER, v);
  } catch {}
}

export function cleanUsername(v: string) {
  return v.trim().replace(/^@+/, "").replace(/\s+/g, "");
}

export function getLogoSrc(): string {
  try {
    return localStorage.getItem(KEY_LOGO) || DEFAULT_LOGO;
  } catch {
    return DEFAULT_LOGO;
  }
}

export function resetLogo() {
  try {
    localStorage.removeItem(KEY_LOGO);
  } catch {}
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Image load failed"));
    img.src = src;
  });
}

/** Persist a logo data URL (or the default logo path, which clears the custom one). */
export function persistLogo(src: string) {
  if (src === DEFAULT_LOGO) return resetLogo();
  try {
    localStorage.setItem(KEY_LOGO, src);
  } catch {
    throw new Error("Browser storage full — logo save nahi hua.");
  }
}

/** Resize an uploaded image to a 320×320 square (centre crop) — NOT persisted yet. */
export async function fileToLogoData(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const c = document.createElement("canvas");
    c.width = c.height = 320;
    const ctx = c.getContext("2d")!;
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 320, 320);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Resize an uploaded image to a 320×320 square (centre crop) and persist it. */
export async function saveLogoFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const c = document.createElement("canvas");
    c.width = c.height = 320;
    const ctx = c.getContext("2d")!;
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 320, 320);
    const data = c.toDataURL("image/png");
    try {
      localStorage.setItem(KEY_LOGO, data);
    } catch {
      throw new Error("Browser storage full — logo save nahi hua.");
    }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
