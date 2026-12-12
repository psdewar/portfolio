"use client";
import React from "react";
import { PlayIcon, PauseIcon, SkipBackIcon, SkipForwardIcon } from "@phosphor-icons/react";

const HIT = "w-11 h-11";

const FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 focus-visible:ring-inset";

interface TransportProps {
  isPlaying: boolean;
  onToggle: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  playLabel?: string;
  playDisabled?: boolean;
  prevClassName?: string;
  className?: string;
}

export const Transport: React.FC<TransportProps> = ({
  isPlaying,
  onToggle,
  onPrev,
  onNext,
  playLabel,
  playDisabled,
  prevClassName = "",
  className = "",
}) => {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  const skip = `${HIT} shrink-0 rounded-full flex items-center justify-center text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-raised active:bg-neutral-200 dark:active:bg-line transition-colors cursor-pointer ${FOCUS}`;

  return (
    <div className={`flex items-center md:gap-2 ${className}`}>
      {onPrev ? (
        <button type="button" onClick={stop(onPrev)} aria-label="Previous track" className={`${skip} ${prevClassName}`}>
          <SkipBackIcon size={20} weight="fill" />
        </button>
      ) : (
        <span className={`${HIT} shrink-0`} aria-hidden />
      )}
      <button
        type="button"
        onClick={stop(onToggle)}
        disabled={playDisabled}
        aria-label={playLabel ?? (isPlaying ? "Pause" : "Play")}
        className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center text-white dark:text-neutral-900 bg-neutral-900 dark:bg-white hover:scale-[1.04] active:scale-[0.96] motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 transition-transform cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface`}
      >
        {isPlaying ? (
          <PauseIcon size={22} weight="fill" />
        ) : (
          <PlayIcon size={22} weight="fill" className="ml-px" />
        )}
      </button>
      {onNext ? (
        <button type="button" onClick={stop(onNext)} aria-label="Next track" className={skip}>
          <SkipForwardIcon size={20} weight="fill" />
        </button>
      ) : (
        <span className={`${HIT} shrink-0`} aria-hidden />
      )}
    </div>
  );
};
