"use client";

import { useEffect, useRef, useState } from "react";
import { PlayIcon } from "@phosphor-icons/react";

export interface RowClip {
  id: string;
  src: string;
  poster: string;
  title?: string;
  caption?: string;
  landscape?: boolean;
}

function Tile({ clip }: { clip: RowClip }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  // One video plays at a time across the page.
  useEffect(() => {
    const onPlay = (e: Event) => {
      if (e.target !== ref.current) ref.current?.pause();
    };
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);

  return (
    <figure className="m-0 flex shrink-0 snap-start flex-col gap-2">
    <div
      className="relative h-[300px] overflow-hidden lg:h-[calc((100cqw-36px)/3.465)] rounded-lg bg-black"
      style={{ aspectRatio: clip.landscape ? "16 / 9" : "9 / 16" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={clip.poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      {started && (
        <video
          ref={ref}
          src={clip.src}
          poster={clip.poster}
          className="absolute inset-0 h-full w-full object-contain"
          controls
          autoPlay
          playsInline
          preload="none"
        />
      )}
      {!started && (
        <button
          type="button"
          onClick={() => setStarted(true)}
          aria-label={clip.title ? `Play ${clip.title}` : "Play clip"}
          className="group absolute inset-0"
        >
          <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.6)_0%,rgba(0,0,0,0)_46%)]" />
          <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white transition-[background-color,border-color,transform] duration-200 group-hover:scale-[1.06] group-hover:border-[#d4a553] group-hover:bg-[#d4a553]">
            <PlayIcon size={22} weight="fill" className="ml-[2px]" />
          </span>
        </button>
      )}
    </div>
    {clip.caption && <figcaption className="w-0 min-w-full text-sm text-neutral-500 dark:text-neutral-400">{clip.caption}</figcaption>}
    </figure>
  );
}

// Equal-height clips: one fitted row on desktop, a swipeable strip flush to the screen edge below lg.
export default function VideoRow({ clips }: { clips: RowClip[] }) {
  return (
    <div style={{ containerType: "inline-size" }} className="-mx-5 flex scroll-pl-5 snap-x snap-mandatory gap-3 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:scroll-pl-0 sm:px-0 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
      {clips.map((c) => (
        <Tile key={c.id} clip={c} />
      ))}
    </div>
  );
}
