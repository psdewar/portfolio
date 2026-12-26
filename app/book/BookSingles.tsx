"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ScrollStrip } from "../components/VideoRow";
import { ACCENT_OUTLINE } from "./book-tokens";
import { PauseGlyph, PlayGlyph } from "../components/MediaGlyphs";
import { useAudio } from "../contexts/AudioContext";
import { TRACK_DATA } from "../data/tracks";

const LATEST = ["best-foot-forward", "patience", "right-one"]
  .map((id) => TRACK_DATA.find((t) => t.id === id))
  .filter((t): t is (typeof TRACK_DATA)[number] => !!t && !!t.releaseDate);

export default function BookSingles() {
  const { loadTrack, currentTrack, isPlaying, isLoading, pause } = useAudio();
  // Optimistic UI: the glyph follows the press instantly, then yields to the real player.
  const [intent, setIntent] = useState<{ id: string; playing: boolean } | null>(null);
  const realPlaying = isPlaying || isLoading;
  useEffect(() => {
    if (!intent) return;
    if (!intent.playing) {
      if (!(currentTrack?.id === intent.id && isPlaying)) setIntent(null);
      return;
    }
    if (currentTrack?.id === intent.id && isPlaying) return setIntent(null);
    if (realPlaying) return;
    // Nothing loading or playing (rejected, errored, or another player took over): flip back.
    const timer = setTimeout(() => setIntent(null), 400);
    return () => clearTimeout(timer);
  }, [intent, currentTrack?.id, isPlaying, realPlaying]);
  return (
    <section id="singles" className="min-w-0 scroll-mt-6 lg:self-start">
      {/* Sizes read the host row's container (100cqw) and --row-h, so squares match the wide tile's video height. */}
      <ScrollStrip as="ul" className="m-0 list-none p-0 lg:-ml-[calc(var(--row-h)*16/9+var(--grid-gap))] lg:pl-[calc(var(--row-h)*16/9+var(--grid-gap))] lg:scroll-pl-[calc(var(--row-h)*16/9+var(--grid-gap))]">
        {LATEST.map((t) => {
          const hosted = (t.source ?? "hosted") === "hosted";
          const active = intent ? intent.id === t.id && intent.playing : currentTrack?.id === t.id && (isPlaying || isLoading);
          const Glyph = active ? PauseGlyph : PlayGlyph;
          const cover = (
            <span className="relative block">
              <Image
                src={t.thumbnail!}
                alt={`${t.title} cover`}
                width={400}
                height={400}
                sizes="(min-width: 1024px) 25vw, (min-width: 640px) 40vw, 85vw"
                className="aspect-square w-full bg-neutral-200 object-cover dark:bg-raised"
              />
              {hosted && (
                <span className="play-badge absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-200 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))] group-hover:scale-[1.04]">
                  <Glyph width={32} height={36} />
                </span>
              )}
            </span>
          );
          return (
            <li key={t.id} className="w-[calc(var(--cw,100vw)*0.85)] shrink-0 snap-start sm:w-[calc((var(--cw,100vw)_-_2_*_var(--grid-gap,12px))/2.5)] lg:w-[var(--row-h)]">
              {hosted ? (
                <button
                  type="button"
                  aria-label={`${active ? "Pause" : "Play"} ${t.title}`}
                  onClick={() => {
                    if (active) {
                      setIntent({ id: t.id, playing: false });
                      pause();
                      return;
                    }
                    setIntent({ id: t.id, playing: true });
                    loadTrack({ id: t.id, title: t.title, artist: t.artist, src: t.audioUrl, thumbnail: t.thumbnail, duration: t.duration }, true).catch(() => setIntent(null));
                  }}
                  className={`group block w-full cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ACCENT_OUTLINE}`}
                >
                  {cover}
                </button>
              ) : (
                <Link href={`/${t.id}`} aria-label={t.title} className="block w-full">
                  {cover}
                </Link>
              )}
            </li>
          );
        })}
      </ScrollStrip>
      <p className="m-0 mt-2 text-sm text-neutral-500 lg:leading-5 [@media(min-width:1024px)_and_(max-width:1279px)]:text-[12px] dark:text-neutral-400">
        <span className="block font-medium text-gray-900 dark:text-white">Latest singles</span>
        ℗ Lyrist Records
      </p>
    </section>
  );
}
