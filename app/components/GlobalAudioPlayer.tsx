"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useAudio, useAudioTime } from "../contexts/AudioContext";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { ArrowRightIcon } from "@phosphor-icons/react";
import {
  getLyrics,
  getCurrentLyric,
  isCtaLyric,
} from "../lib/lyrics";
import { useLiveStatus } from "../hooks/useLiveStatus";
import { useScrollLocked } from "../hooks/useScrollLock";
import { isSignPath } from "../lib/route-checks";
import { PlayerRow } from "./player/PlayerRow";
import { lyricTextClass } from "./player/lyricSize";

const FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 focus-visible:ring-inset";

const CARD =
  "pointer-events-auto cursor-pointer bg-white/65 hover:bg-white/75 dark:bg-surface/70 dark:hover:bg-surface/80 backdrop-blur-xl backdrop-saturate-150 transition-colors shadow-lg shadow-slate-900/15 dark:shadow-black/40 ring-1 ring-black/5 dark:ring-white/10";

const LyricView: React.FC<{
  trackId: string;
  hasLyrics?: boolean;
  trackTitle?: string;
}> = ({ trackId, hasLyrics, trackTitle }) => {
  useAudioTime();
  const { getLyricTime } = useAudio();
  const lyric = getCurrentLyric(trackId, getLyricTime());
  if (isCtaLyric(lyric)) {
    return (
      <Link
        href="/shop"
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto inline-flex items-center gap-1.5 text-base font-medium text-orange-500 hover:text-pink-500 transition-colors"
      >
        Get full lyrics
        <ArrowRightIcon size={14} weight="bold" />
      </Link>
    );
  }
  if (lyric?.text) {
    return (
      <p className={`font-medium text-neutral-800 dark:text-white/85 text-left break-words w-full ${lyricTextClass(lyric.text)}`}>
        {lyric.text}
      </p>
    );
  }
  if (hasLyrics) {
    return (
      <p
        className={`font-medium text-neutral-600 dark:text-white/55 text-left break-words ${lyricTextClass("Read lyrics here...")}`}
      >
        Read lyrics here...
      </p>
    );
  }
  if (trackTitle) {
    return (
      <p
        title={trackTitle}
        className={`font-medium text-neutral-800 dark:text-white/85 w-full text-left break-words ${lyricTextClass(trackTitle)}`}
      >
        {trackTitle}
      </p>
    );
  }
  return null;
};

export const GlobalAudioPlayer: React.FC = () => {
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    currentTrack,
    isPlaying,
    duration,
    buffered,
    isLoading,
    error,
    toggle,
    pause,
    seekTo,
    nextTrack,
    previousTrack,
  } = useAudio();
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const isModalOpen = useScrollLocked();

  const isHirePage = pathname === "/hire";
  const isFundPage = pathname.startsWith("/fund") || isSignPath(pathname);
  const isLivePage = pathname === "/live";
  const isOverlayOpen = !!searchParams?.get("play");
  const { live: isStreamLive } = useLiveStatus({ enabled: isLivePage });
  const isPlayerSuppressedRoute =
    isHirePage || isFundPage || (isLivePage && isStreamLive);
  const isVisible =
    !!currentTrack &&
    !isPlayerSuppressedRoute &&
    !isOverlayOpen;

  useEffect(() => {
    if (isPlayerSuppressedRoute && isPlaying) pause();
  }, [isPlayerSuppressedRoute, isPlaying, pause]);

  // --player-h is the player's height while visible. /listen pads the page with it; elsewhere,
  // clear what the player would cover with max(<baseline>, var(--player-h, 0px)) as a bottom
  // offset or padding, never a hardcoded one.
  useEffect(() => {
    if (!bar) return;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty("--player-h", `${bar.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--player-h");
    };
  }, [bar]);

  if (!isVisible) return null;

  const lyricsData = getLyrics(currentTrack.id);

  const openOverlay = () => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("play", currentTrack.id);
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const lyricProps: React.HTMLAttributes<HTMLDivElement> = {
    role: "button",
    tabIndex: 0,
    "aria-label": "Open track view",
    className: FOCUS,
    onKeyDown: (e) => {
      if (
        e.target === e.currentTarget &&
        (e.key === " " || e.key === "Enter")
      ) {
        e.preventDefault();
        openOverlay();
      }
    },
  };

  return (
    <div
      ref={setBar}
      inert={isModalOpen}
      aria-hidden={isModalOpen || undefined}
      className={`${isModalOpen ? "invisible " : ""}fixed bottom-0 left-0 right-0 z-[60] pointer-events-none pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]`}
    >
      <div className="w-full max-w-3xl mx-auto px-5 sm:px-6 lg:px-8">
        <PlayerRow
          onClick={openOverlay}
          seekable
          track={currentTrack.id}
          surface="mini"
          className={CARD}
          art={
            currentTrack.thumbnail ? (
              <img
                src={currentTrack.thumbnail}
                alt={currentTrack.title}
                className="w-full h-full object-cover"
              />
            ) : null
          }
          lyricProps={lyricProps}
          duration={duration}
          buffered={buffered}
          isLoading={isLoading}
          error={error}
          onSeek={seekTo}
          isPlaying={isPlaying || isLoading}
          onToggle={toggle}
          onPrev={previousTrack}
          prevClassName="[@media(max-width:359px)]:hidden"
          onNext={nextTrack}
        >
          <LyricView
            trackId={currentTrack.id}
            hasLyrics={!!lyricsData}
            trackTitle={currentTrack.title}
          />
        </PlayerRow>
      </div>
    </div>
  );
};
