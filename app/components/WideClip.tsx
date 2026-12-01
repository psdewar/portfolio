"use client";

import { useEffect, useRef, useState } from "react";
import { PlayIcon } from "@phosphor-icons/react";

// Full-width 16:9 clip for desktop. Poster loads lazily; the video loads only on play.
export default function WideClip({ src, poster, title }: { src: string; poster: string; title?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  // Stay exclusive with every other video on the page (carousel players included).
  useEffect(() => {
    const onPlay = (e: Event) => {
      if (e.target !== ref.current) ref.current?.pause();
    };
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);

  // Pause the other players when this one starts.
  const onPlay = () => {
    document.querySelectorAll("video").forEach((v) => {
      if (v !== ref.current) v.pause();
    });
  };

  return (
    <div className="relative overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "16 / 9" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      {started && (
        <video
          ref={ref}
          src={src}
          poster={poster}
          className="absolute inset-0 h-full w-full object-contain"
          controls
          autoPlay
          playsInline
          preload="none"
          onPlay={onPlay}
        />
      )}
      {!started && (
        <button type="button" onClick={() => setStarted(true)} aria-label={title ? `Play ${title}` : "Play clip"} className="group absolute inset-0">
          <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.6)_0%,rgba(0,0,0,0)_46%)]" />
          <span className="absolute left-1/2 top-1/2 flex h-[62px] w-[62px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white transition-[background-color,border-color,transform] duration-200 group-hover:scale-[1.06] group-hover:border-[#d4a553] group-hover:bg-[#d4a553]">
            <PlayIcon size={28} weight="fill" className="ml-[3px]" />
          </span>
        </button>
      )}
    </div>
  );
}
