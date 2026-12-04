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
// `strip`: vertical tile sized from its VerticalStrip (about 2.5 tiles across), not from --row-h.
export function Tile({ clip, fill = false, bleed = false, strip = false, className = "" }: { clip: RowClip; fill?: boolean; bleed?: boolean; strip?: boolean; className?: string }) {
  return (
    <figure className={`${className} m-0 flex shrink-0 snap-start flex-col gap-2 ${clip.landscape && !fill ? "-mx-5 sm:mx-0" : ""} ${clip.landscape && fill && bleed ? "-mx-4 sm:mx-0" : ""}`}>
    <div
      className={`relative overflow-hidden bg-black ${clip.landscape ? "aspect-video w-full" : strip ? "aspect-[9/16] w-[85cqw] sm:w-[calc((100cqw_-_2_*_var(--grid-gap,12px))/2.5)] lg:w-[calc((100cqw_-_3_*_var(--grid-gap,12px))/4)]" : "aspect-[9/16] w-[58vw] sm:w-[220px]"} ${fill || strip ? "" : "lg:aspect-[var(--ar)] lg:w-auto lg:h-[calc((100cqw-3*var(--grid-gap,12px))/3.465)]"}`}
      style={{ "--ar": clip.landscape ? "16 / 9" : "9 / 16" } as React.CSSProperties}
    >
      <ClipVideo src={clip.src} poster={clip.poster} title={clip.title} />
    </div>
    {clip.caption && <figcaption className={`w-0 min-w-full text-sm lg:leading-5 [@media(min-width:1024px)_and_(max-width:1279px)]:text-[12px] ${clip.landscape && !fill ? "px-5 sm:px-0" : ""} ${clip.landscape && fill && bleed ? "px-4 sm:px-0" : ""} ${fill ? "text-[var(--ink-dim)]" : "text-neutral-500 dark:text-neutral-400"}`}>{clip.captionTitle && <span className={`block font-medium ${fill ? "text-[var(--paper)]" : "text-gray-900 dark:text-white"}`}>{clip.captionTitle}</span>}{clip.caption}</figcaption>}
    </figure>
  );
}

// Horizontal swipe row, full-bleed with 20px leading padding below sm. Children are `shrink-0 snap-start` items sized by the host.
// From sm up the right edge also bleeds to the viewport edge (margin and padding cancel, so tile sizes hold): `basis`
// is what the page gutter is measured against, the strip's parent width ("pct") or the nearest container ("cqw").
export function ScrollStrip({ as: Tag = "div", basis = "pct", className = "", children }: { as?: "div" | "ul"; basis?: "pct" | "cqw"; className?: string; children: React.ReactNode }) {
  const bleed = basis === "cqw" ? "sm:mr-[calc((100cqw_-_100vw)/2)] sm:pr-[calc((100vw_-_100cqw)/2)]" : "sm:mr-[calc((100%_-_100vw)/2)] sm:pr-[calc((100vw_-_100%)/2)]";
  return (
    <Tag className={`${bleed} -mx-5 flex min-w-0 scroll-pl-5 snap-x snap-mandatory gap-[var(--grid-gap,12px)] overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:scroll-pl-0 sm:px-0 [&::-webkit-scrollbar]:hidden ${className}`}>
      {children}
    </Tag>
  );
}

// Vertical clips: 85% wide on phones, ~2.5 across on tablets, 4 edge to edge from lg (sized from the strip's own width).
export function VerticalStrip({ clips }: { clips: RowClip[] }) {
  return (
    <ScrollStrip className="[container-type:inline-size]">
      {clips.map((c) => (
        <Tile key={c.id} clip={c} strip />
      ))}
    </ScrollStrip>
  );
}
