"use client";

import { useRef, useState } from "react";
import { useBleed } from "../lib/useBleed";
import { originalOnError, posterSrc, retryBroken } from "../lib/posterSrc";
import ClipVideo from "./ClipVideo";
import ClipFeedDialog from "./ClipFeedDialog";
import type { FeedEndSpec } from "./feedEnds";
import { feedAt, type FeedClip } from "./ClipFeed";
import { PlayGlyph } from "./MediaGlyphs";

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
export function Tile({ clip, fill = false, bleed = false, strip = false, expand = false, end, className = "" }: { clip: RowClip; fill?: boolean; bleed?: boolean; strip?: boolean; expand?: boolean; end?: FeedEndSpec; className?: string }) {
  const [open, setOpen] = useState<{ trigger: HTMLElement; clips: FeedClip[]; startIndex: number } | null>(null);
  const openFeed = (trigger: HTMLElement) => {
    const feed = feedAt(clip.id);
    if (feed) setOpen({ trigger, ...feed });
  };
  const poster = posterSrc(clip.poster, clip.landscape ? 1080 : 640);
  return (
    <figure className={`${className} m-0 flex shrink-0 snap-start flex-col gap-2 ${clip.landscape && !fill ? "-mx-5 sm:mx-0" : ""} ${clip.landscape && fill && bleed ? "-mx-4 sm:mx-0" : ""}`}>
    <div
      className={`relative overflow-hidden bg-black ${clip.landscape ? "aspect-video w-full" : strip ? "aspect-[9/16] w-[calc(var(--cw,100vw)*0.85)] sm:w-[calc((var(--cw,100vw)_-_2_*_var(--grid-gap,12px))/2.5)] lg:w-[calc((var(--cw,100vw)_-_3_*_var(--grid-gap,12px))/4)]" : "aspect-[9/16] w-[58vw] sm:w-[220px]"} ${fill || strip ? "" : "lg:aspect-[var(--ar)] lg:w-auto lg:h-[calc((100cqw-3*var(--grid-gap,12px))/3.465)]"}`}
      style={{ "--ar": clip.landscape ? "16 / 9" : "9 / 16" } as React.CSSProperties}
    >
      {expand ? (
        <button type="button" aria-label={`Play ${clip.title ?? "clip"}`} onClick={(e) => openFeed(e.currentTarget)} className="group absolute inset-0 flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={retryBroken} onError={originalOnError(clip.poster)} src={poster} loading="lazy" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <span className="relative transition-transform duration-200 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))] group-hover:scale-[1.04]">
            <PlayGlyph width={32} height={36} />
          </span>
        </button>
      ) : (
        <ClipVideo src={clip.src} poster={clip.poster} title={clip.title} />
      )}
    </div>
    {clip.caption && <figcaption className={`w-0 min-w-full text-sm lg:leading-5 [@media(min-width:1024px)_and_(max-width:1279px)]:text-[12px] ${clip.landscape && !fill ? "px-5 sm:px-0" : ""} ${clip.landscape && fill && bleed ? "px-4 sm:px-0" : ""} ${fill ? "text-[var(--ink-dim)]" : "text-neutral-500 dark:text-neutral-400"}`}>{clip.captionTitle && <span className={`block font-medium ${fill ? "text-[var(--paper)]" : "text-gray-900 dark:text-white"}`}>{clip.captionTitle}</span>}{clip.caption}</figcaption>}
    {open && <ClipFeedDialog clips={open.clips} startIndex={open.startIndex} startTime={0} trigger={open.trigger} end={end} onClose={() => setOpen(null)} />}
    </figure>
  );
}

// Horizontal swipe row, full-bleed with 20px leading padding below sm. Children are `shrink-0 snap-start` items sized by the host.
// From sm up the strip bleeds to the viewport edge (right only, or both sides with `bleedBoth`): margin and padding cancel,
// so tile sizes hold. The gutters are measured (useBleed), since container query units are missing in Safari 15.
export function ScrollStrip({ as: Tag = "div", bleedBoth = false, className = "", children }: { as?: "div" | "ul"; bleedBoth?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useBleed(ref);
  const left = bleedBoth ? "sm:ml-[calc(var(--gl,0px)*-1)] sm:pl-[var(--gl,0px)] sm:scroll-pl-[var(--gl,0px)]" : "sm:ml-0 sm:pl-0 sm:scroll-pl-0";
  const edges = `${left} sm:mr-[calc(var(--gr,0px)*-1)] sm:pr-[var(--gr,0px)]`;
  return (
    <Tag ref={ref as never} className={`${edges} -mx-5 flex min-w-0 scroll-pl-5 snap-x snap-mandatory gap-[var(--grid-gap,12px)] overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
      {children}
    </Tag>
  );
}

// Vertical clips: 85% wide on phones, ~2.5 across on tablets, 4 edge to edge from lg (sized from the strip's own width).
export function VerticalStrip({ clips, expand = false, end }: { clips: RowClip[]; expand?: boolean; end?: FeedEndSpec }) {
  return (
    <div className="[container-type:inline-size]">
      <ScrollStrip bleedBoth className="[container-type:inline-size]">
        {clips.map((c) => (
          <Tile key={c.id} clip={c} strip expand={expand} end={end} />
        ))}
      </ScrollStrip>
    </div>
  );
}
