import { getImageProps } from "next/image";
import type { SyntheticEvent } from "react";

// One optimizer URL at `width` px (a next/image size), shared by <img> and <video poster> so a cover is fetched once.
export function posterSrc(src: string, width: 640 | 1080 | 1920): string {
  if (!src) return src;
  return getImageProps({ src, alt: "", width: width / 2, height: width / 2 }).props.src;
}

// The optimizer can refuse (Vercel quota), so a failed <img> loads the original file.
export const originalOnError = (src: string) => (e: SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.getAttribute("src") === src) return;
  img.removeAttribute("srcset");
  img.src = src;
};

// An error that fired before hydration never reached onError; reassigning src fires it again.
export const retryBroken = (img: HTMLImageElement | null) => {
  if (img?.complete && img.getAttribute("src") && !img.naturalWidth) img.src = img.src;
};
