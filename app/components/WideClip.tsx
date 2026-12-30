"use client";

import { useState } from "react";
import ClipVideo from "./ClipVideo";
import ClipFeedDialog from "./ClipFeedDialog";
import type { FeedEndSpec } from "./feedEnds";
import { feedAt, type FeedClip } from "./ClipFeed";
import { PlayGlyph } from "./MediaGlyphs";
import { originalOnError, posterSrc, retryBroken } from "../lib/posterSrc";

export default function WideClip({ id, src, poster, title, expand = false, end }: { id?: string; src: string; poster: string; title?: string; expand?: boolean; end?: FeedEndSpec }) {
  const [open, setOpen] = useState<{ trigger: HTMLElement; clips: FeedClip[]; startIndex: number } | null>(null);
  const openFeed = (trigger: HTMLElement) => {
    const feed = id ? feedAt(id) : null;
    if (feed) setOpen({ trigger, ...feed });
  };
  const cover = posterSrc(poster, 1920);
  return (
    <div className="relative overflow-hidden bg-black" style={{ aspectRatio: "16 / 9" }}>
      {expand ? (
        <button type="button" aria-label={`Play ${title ?? "clip"}`} onClick={(e) => openFeed(e.currentTarget)} className="group absolute inset-0 flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={retryBroken} onError={originalOnError(poster)} src={cover} loading="lazy" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <span className="relative transition-transform duration-200 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))] group-hover:scale-[1.04]">
            <PlayGlyph width={32} height={36} />
          </span>
        </button>
      ) : (
        <ClipVideo src={src} poster={poster} title={title} />
      )}
      {open && <ClipFeedDialog clips={open.clips} startIndex={open.startIndex} startTime={0} trigger={open.trigger} end={end} onClose={() => setOpen(null)} />}
    </div>
  );
}
