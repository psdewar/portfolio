"use client";

import { useRef, useState } from "react";
import { PlayGlyph } from "./MediaGlyphs";

// One <video> for the whole life of the clip. Before the first tap it has no controls and a bare glyph
// overlays the poster; the tap starts playback on this same element (no remount, no second poster) and
// switches to native controls. The poster is also the element's background so loading never flashes black. preload="none" keeps media fetched on play.
export default function ClipVideo({ src, poster, title }: { src: string; poster: string; title?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  return (
    <>
      <video ref={ref} src={src} poster={poster} style={{ background: `center / cover url(${poster})` }} className="absolute inset-0 h-full w-full object-cover" controls={started} playsInline preload="none" />
      {!started && (
        <button
          type="button"
          aria-label={`Play ${title ?? "clip"}`}
          onClick={() => {
            setStarted(true);
            ref.current?.play().catch(() => {});
          }}
          className="group absolute inset-0 flex items-center justify-center"
        >
          <span className="transition-transform duration-200 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))] group-hover:scale-[1.04]">
            <PlayGlyph width={32} height={36} />
          </span>
        </button>
      )}
    </>
  );
}
