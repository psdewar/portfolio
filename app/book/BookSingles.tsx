"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ACCENT_OUTLINE } from "./book-tokens";
import { PauseGlyph, PlayGlyph } from "../components/MediaGlyphs";
import { useAudio } from "../contexts/AudioContext";
import { TRACK_DATA } from "../data/tracks";
import { formatMonthYear } from "../lib/dates";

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
    <section id="singles" className="min-w-0 scroll-mt-6 lg:self-end">
      <h3 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">Latest singles</h3>
      <ul className="m-0 grid list-none grid-cols-3 gap-[var(--grid-gap,12px)] p-0">
        {LATEST.map((t) => {
          const hosted = (t.source ?? "hosted") === "hosted";
          const active = intent ? intent.id === t.id && intent.playing : currentTrack?.id === t.id && (isPlaying || isLoading);
          const Glyph = active ? PauseGlyph : PlayGlyph;
          const cover = (
            <span className="relative block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={t.thumbnail}
                alt={`${t.title} cover`}
                width={400}
                height={400}
                loading="lazy"
                className="aspect-square w-full bg-neutral-200 object-cover dark:bg-neutral-800"
              />
              {hosted && (
                <span className="play-badge absolute left-1/2 top-1/2 flex h-[22px] w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center transition-transform duration-200 group-hover:scale-[1.04]">
                  <Glyph />
                </span>
              )}
            </span>
          );
          const label = (
            <span className="mt-2 block min-w-0 text-left">
              <span className="block text-sm font-medium leading-tight text-gray-900 lg:leading-5 dark:text-white">{t.title}</span>
              <span className="block text-sm text-neutral-500 dark:text-neutral-400">{formatMonthYear(t.releaseDate!)}</span>
            </span>
          );
          return (
            <li key={t.id} className="min-w-0">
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
                  {label}
                </button>
              ) : (
                <Link href={`/${t.id}`} className="block w-full">
                  {cover}
                  {label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
