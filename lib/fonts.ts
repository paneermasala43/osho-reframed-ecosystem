import { Doto, Inter, Noto_Sans_Devanagari } from "next/font/google";

/** Dot-matrix font (Nothing-phone style) for the footer. */
export const doto = Doto({ subsets: ["latin"], weight: ["700", "900"], variable: "--font-dot-matrix", display: "swap" });

export const deva = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-deva",
  display: "swap",
});

export const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/** Font family string usable in canvas `ctx.font`. */
export const CAPTION_FONT = deva.style.fontFamily;

export async function ensureCaptionFont() {
  try {
    await document.fonts.load(`800 90px ${CAPTION_FONT}`, "अआ abc");
  } catch {
    /* canvas will fall back to a system font */
  }
}
