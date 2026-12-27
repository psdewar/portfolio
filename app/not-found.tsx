"use client";
import Image from "next/image";
import Link from "next/link";
import { PlayGlyph } from "./components/MediaGlyphs";
import { useAudio } from "./contexts/AudioContext";
import { latestPublicTrack } from "./data/supporter-config";
import { toPlayerTrack } from "./data/tracks";

const single = latestPublicTrack();

export default function NotFound() {
  const { loadTrack } = useAudio();

  // Start inside the tap: iPhones block sound that starts after the page changes.
  const play = (e: React.MouseEvent) => {
    if (!single || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    loadTrack(toPlayerTrack(single), true, false, true);
  };

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center pb-14 pt-6 text-center">
      <h1 className="mb-1 whitespace-nowrap font-bebas text-[length:calc((100vw-2rem)/4.8)] leading-none text-neutral-800 dark:text-neutral-200 sm:text-[15vw]">404 not found</h1>
      {single && (
        <Link
          href={`/listen?play=${single.id}`}
          onClick={play}
          aria-label={`Play my latest single instead: ${single.title}`}
          className="group block w-full outline-none [--cover:100vw] [--line:calc(100vw-2rem)] focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 sm:w-[var(--cover)] sm:[--cover:min(24rem,45vh)] sm:[--line:var(--cover)]"
        >
          {/* The line is 11.4em wide, so this size makes it as wide as the cover. */}
          <span className="mb-5 block whitespace-nowrap text-[length:calc(var(--line)/11.5)] font-normal leading-tight text-neutral-900 dark:text-white">
            Play my latest single instead
          </span>
          <span className="relative block aspect-square overflow-hidden sm:rounded-[2px]">
            <Image
              src={single.thumbnail}
              alt=""
              fill
              sizes="(min-width: 640px) 384px, 100vw"
              priority
              className="object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center transition-transform duration-200 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.45))] group-hover:scale-[1.04]">
              <PlayGlyph width={32} height={36} />
            </span>
          </span>
        </Link>
      )}
    </div>
  );
}
