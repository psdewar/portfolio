"use client";

import { useEffect, useRef, useState } from "react";
import { PlayIcon } from "@phosphor-icons/react";

export interface RowClip {
  id: string;
  src: string;
  poster: string;
  title?: string;
  caption?: string;
  captionTitle?: string;
  landscape?: boolean;
}

// `fill`: full-width 16:9 at every breakpoint (no /book row-height math), captions in the host page's ink vars.
export function Tile({ clip, fill = false }: { clip: RowClip; fill?: boolean }) {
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
    <figure className={`m-0 flex shrink-0 snap-start flex-col gap-2 ${clip.landscape && !fill ? "-mx-5 sm:mx-0" : ""}`}>
    <div
      className={`relative overflow-hidden bg-black ${clip.landscape ? "aspect-video w-full" : "aspect-[9/16] w-[58vw] sm:w-[220px]"} ${fill ? "" : "lg:aspect-[var(--ar)] lg:w-auto lg:h-[calc((100cqw-3*var(--grid-gap,12px))/3.465)]"}`}
      style={{ "--ar": clip.landscape ? "16 / 9" : "9 / 16" } as React.CSSProperties}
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
          <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center border-2 border-white/90 bg-black/45 text-white transition-[background-color,border-color,transform] duration-200 group-hover:scale-[1.06] group-hover:border-[#d4a553] group-hover:bg-[#d4a553]">
            <PlayIcon size={22} weight="fill" className="ml-[2px]" />
          </span>
        </button>
      )}
    </div>
    {clip.caption && <figcaption className={`w-0 min-w-full text-sm lg:leading-5 [@media(min-width:1024px)_and_(max-width:1279px)]:text-[12px] ${clip.landscape && !fill ? "px-5 sm:px-0" : ""} ${fill ? "text-[var(--ink-dim)]" : "text-neutral-500 dark:text-neutral-400"}`}>{clip.captionTitle && <span className={`block font-medium ${fill ? "text-[var(--paper)]" : "text-gray-900 dark:text-white"}`}>{clip.captionTitle}</span>}{clip.caption}</figcaption>}
    </figure>
  );
}

// Vertical clips: swipe row below lg (full-bleed, 20px leading padding), one fitted row from lg up.
export function VerticalStrip({ clips }: { clips: RowClip[] }) {
  return (
    <div className="-mx-5 flex min-w-0 scroll-pl-5 snap-x snap-mandatory gap-[var(--grid-gap,12px)] overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:scroll-pl-0 sm:px-0 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
      {clips.map((c) => (
        <Tile key={c.id} clip={c} />
      ))}
    </div>
  );
}
