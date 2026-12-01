"use client";

import Link from "next/link";
import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { useAudio } from "../contexts/AudioContext";
import { TRACK_DATA } from "../data/tracks";
import { formatMonthYear } from "../lib/dates";

const LATEST = ["best-foot-forward", "patience", "right-one"]
  .map((id) => TRACK_DATA.find((t) => t.id === id))
  .filter((t): t is (typeof TRACK_DATA)[number] => !!t && !!t.releaseDate);

export default function BookSingles() {
  const { loadTrack, currentTrack, isPlaying, pause } = useAudio();
  return (
    <section className="min-w-0 lg:self-end">
      <h3 className="mb-2 text-xl font-semibold text-gray-900 dark:text-white">Latest singles</h3>
      <ul className="m-0 grid list-none grid-cols-3 gap-[var(--grid-gap,12px)] p-0">
        {LATEST.map((t) => {
          const hosted = (t.source ?? "hosted") === "hosted";
          const active = currentTrack?.id === t.id && isPlaying;
          const Glyph = active ? PauseIcon : PlayIcon;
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
                <>
                  <span className="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/20" />
                  <span className="absolute left-1/2 top-1/2 flex aspect-square w-[34%] min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center border-2 border-white/90 bg-black/45 text-white transition-[background-color,border-color,transform] duration-200 group-hover:scale-[1.06] group-hover:border-[#d4a553] group-hover:bg-[#d4a553]">
                    <Glyph size="55%" weight="fill" className={active ? "" : "ml-[2px]"} />
                  </span>
                </>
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
                  onClick={() =>
                    active
                      ? pause()
                      : loadTrack({ id: t.id, title: t.title, artist: t.artist, src: t.audioUrl, thumbnail: t.thumbnail, duration: t.duration }, true)
                  }
                  className="group block w-full cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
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
