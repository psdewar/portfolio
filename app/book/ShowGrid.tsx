"use client";

import { useRef, useState } from "react";
import { PlayIcon } from "@phosphor-icons/react";
import { getVideoMetadata } from "../lib/videos.config";

interface Clip {
  id: string;
  src: string;
  poster?: string;
  title?: string;
  wide: boolean;
}

function toClip(id: string, wide: boolean): Clip | null {
  const m = getVideoMetadata(id);
  if (!m) return null;
  const useWide = wide && !!m.srcLandscape;
  return {
    id,
    src: useWide ? m.srcLandscape! : m.src,
    poster: useWide ? m.thumbnailLandscape : m.thumbnail,
    title: m.title,
    wide: useWide,
  };
}

export default function ShowGrid({ featuredId, restIds }: { featuredId: string; restIds: string[] }) {
  const players = useRef(new Map<string, HTMLVideoElement>());
  const [playing, setPlaying] = useState<string | null>(null);
  const featured = toClip(featuredId, true);
  const rest = restIds.map((id) => toClip(id, false)).filter((c): c is Clip => !!c);

  const start = (id: string) => {
    players.current.forEach((p, pid) => {
      if (pid !== id) p.pause();
    });
    setPlaying(id);
    const el = players.current.get(id);
    el?.play().catch((err) => {
      if (err.name !== "AbortError") throw err;
    });
  };

  const card = (clip: Clip) => (
    <div
      key={clip.id}
      className="group relative overflow-hidden rounded-lg bg-black"
      style={{ aspectRatio: clip.wide ? "16 / 9" : "9 / 16" }}
    >
      {clip.poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={clip.poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      <video
        ref={(el) => {
          if (el) players.current.set(clip.id, el);
          else players.current.delete(clip.id);
        }}
        src={clip.src}
        poster={clip.poster}
        className={`absolute inset-0 h-full w-full object-contain ${playing === clip.id ? "" : "pointer-events-none opacity-0"}`}
        controls={playing === clip.id}
        playsInline
        loop
        preload="none"
      />
      {playing !== clip.id && (
        <button
          type="button"
          onClick={() => start(clip.id)}
          aria-label={clip.title ? `Play ${clip.title}` : "Play clip"}
          className="absolute inset-0"
        >
          <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.6)_0%,rgba(0,0,0,0)_46%)]" />
          <span className="absolute left-1/2 top-1/2 flex h-[62px] w-[62px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white transition-transform duration-200 group-hover:scale-[1.06]">
            <PlayIcon size={28} weight="fill" className="ml-[3px]" />
          </span>
        </button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {featured && card(featured)}
      {rest.length > 0 && <div className="grid grid-cols-3 gap-4">{rest.map(card)}</div>}
    </div>
  );
}
