"use client";
import React from "react";
import { Transport } from "./Transport";
import { Scrubber } from "./Scrubber";

interface PlayerRowProps {
  art?: React.ReactNode;
  children: React.ReactNode;
  lyricProps?: React.HTMLAttributes<HTMLDivElement>;
  lyricPadding?: string;
  seekable?: boolean;
  track?: string;
  surface?: "mini" | "overlay";
  seekInset?: string;
  active?: boolean;
  duration: number;
  buffered: number;
  isLoading?: boolean;
  error?: boolean;
  onSeek: (time: number) => void;
  isPlaying: boolean;
  onToggle: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  playLabel?: string;
  playDisabled?: boolean;
  prevClassName?: string;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
}

export const PlayerRow: React.FC<PlayerRowProps> = ({
  art,
  children,
  lyricProps,
  lyricPadding = "px-3 [@media(max-width:359px)]:px-2",
  seekable,
  track,
  surface,
  seekInset = "inset-x-0",
  active,
  duration,
  buffered,
  isLoading,
  error,
  onSeek,
  isPlaying,
  onToggle,
  onPrev,
  onNext,
  playLabel,
  playDisabled,
  prevClassName,
  className = "",
  onClick,
}) => {
  const hasArt = art !== undefined;
  const pulse = isLoading ? "animate-pulse" : "";
  const { className: lyricClassName = "", ...lyricRest } = lyricProps ?? {};

  return (
    <div
      onClick={onClick}
      className={`relative grid grid-rows-[3px_64px] md:grid-rows-[3px_72px] ${
        hasArt
          ? "grid-cols-[64px_minmax(0,1fr)_auto] md:grid-cols-[72px_minmax(0,1fr)_auto]"
          : "grid-cols-[minmax(0,1fr)_auto]"
      } ${className}`}
    >
      {hasArt && (
        <div className="col-start-1 row-start-2 overflow-hidden bg-neutral-200 dark:bg-raised">
          {art}
        </div>
      )}

      <div
        {...lyricRest}
        className={`${hasArt ? "col-start-2" : "col-start-1"} row-start-2 flex items-center min-w-0 ${lyricPadding} ${lyricClassName} ${pulse}`}
      >
        <div className="w-full min-w-0">
          {error ? (
            <p className="text-left text-sm font-medium leading-snug text-neutral-600 dark:text-white/55">
              Couldn&apos;t load. Tap play.
            </p>
          ) : (
            children
          )}
        </div>
      </div>

      <Transport
        isPlaying={isPlaying}
        onToggle={onToggle}
        onPrev={onPrev}
        onNext={onNext}
        playLabel={playLabel}
        playDisabled={playDisabled}
        prevClassName={prevClassName}
        className={`${hasArt ? "col-start-3" : "col-start-2"} row-start-2 justify-self-end pr-2 ${pulse}`}
      />

      <Scrubber
        readOnly={!seekable}
        track={track}
        surface={surface}
        active={active}
        duration={duration}
        buffered={buffered}
        onSeek={onSeek}
        isLoading={isLoading}
        className={
          seekable
            ? `absolute ${seekInset} -top-4 h-[35px] z-10`
            : "absolute inset-x-0 top-0 h-[3px]"
        }
        trackClassName={(scrubbing) =>
          seekable
            ? `absolute inset-x-0 bottom-4 ${scrubbing ? "h-1.5" : "h-[3px]"}`
            : "absolute inset-0"
        }
      />
    </div>
  );
};
