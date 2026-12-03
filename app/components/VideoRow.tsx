"use client";

import ClipVideo from "./ClipVideo";

export interface RowClip {
  id: string;
  src: string;
  poster: string;
  title?: string;
  caption?: string;
  captionTitle?: string;
  landscape?: boolean;
}

// `bleed`: with `fill`, landscape tiles cancel the host page's 16px gutter below sm (caption stays aligned).
// `fill`: full-width 16:9 at every breakpoint (no /book row-height math), captions in the host page's ink vars.
export function Tile({ clip, fill = false, bleed = false }: { clip: RowClip; fill?: boolean; bleed?: boolean }) {
  return (
    <figure className={`m-0 flex shrink-0 snap-start flex-col gap-2 ${clip.landscape && !fill ? "-mx-5 sm:mx-0" : ""} ${clip.landscape && fill && bleed ? "-mx-4 sm:mx-0" : ""}`}>
    <div
      className={`relative overflow-hidden bg-black ${clip.landscape ? "aspect-video w-full" : "aspect-[9/16] w-[58vw] sm:w-[220px]"} ${fill ? "" : "lg:aspect-[var(--ar)] lg:w-auto lg:h-[calc((100cqw-3*var(--grid-gap,12px))/3.465)]"}`}
      style={{ "--ar": clip.landscape ? "16 / 9" : "9 / 16" } as React.CSSProperties}
    >
      <ClipVideo src={clip.src} poster={clip.poster} title={clip.title} />
    </div>
    {clip.caption && <figcaption className={`w-0 min-w-full text-sm lg:leading-5 [@media(min-width:1024px)_and_(max-width:1279px)]:text-[12px] ${clip.landscape && !fill ? "px-5 sm:px-0" : ""} ${clip.landscape && fill && bleed ? "px-4 sm:px-0" : ""} ${fill ? "text-[var(--ink-dim)]" : "text-neutral-500 dark:text-neutral-400"}`}>{clip.captionTitle && <span className={`block font-medium ${fill ? "text-[var(--paper)]" : "text-gray-900 dark:text-white"}`}>{clip.captionTitle}</span>}{clip.caption}</figcaption>}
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
