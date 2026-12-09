"use client";

import { useEffect, useState } from "react";
import { loadImage } from "@/lib/branding";

/** Load the watermark logo as an <img> usable by the canvas renderer. */
export function useLogo(src: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let alive = true;
    loadImage(src)
      .then((i) => alive && setImg(i))
      .catch(() => alive && setImg(null));
    return () => {
      alive = false;
    };
  }, [src]);
  return img;
}
