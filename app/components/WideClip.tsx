"use client";

import ClipVideo from "./ClipVideo";

// Full-width 16:9 clip for desktop.
export default function WideClip({ src, poster, title }: { src: string; poster: string; title?: string }) {
  return (
    <div className="relative overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "16 / 9" }}>
      <ClipVideo src={src} poster={poster} title={title} />
    </div>
  );
}
