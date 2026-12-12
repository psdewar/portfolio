"use client";
import React, { useRef, useState } from "react";
import { useAudioTime } from "app/contexts/AudioContext";
import { capturePlayer } from "app/lib/player-analytics";

interface ScrubberProps {
  duration: number;
  buffered: number;
  onSeek: (time: number) => void;
  active?: boolean;
  isLoading?: boolean;
  readOnly?: boolean;
  track?: string;
  surface?: "mini" | "overlay";
  className?: string;
  trackClassName: (isScrubbing: boolean) => string;
}

export const Scrubber: React.FC<ScrubberProps> = ({
  duration,
  buffered,
  onSeek,
  active = true,
  isLoading,
  readOnly,
  track,
  surface,
  className = "",
  trackClassName,
}) => {
  const time = useAudioTime();
  const currentTime = active ? time : 0;
  const trackRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const gesture = useRef({ from: 0, to: 0 });
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const seekFromX = (clientX: number) => {
    const rect = rectRef.current;
    if (!duration || !rect) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    gesture.current.to = pct;
    onSeek(pct * duration);
  };

  const end = (e: React.PointerEvent<HTMLButtonElement>, released = false) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (released && track && surface && isScrubbing) {
      capturePlayer("player_seek", {
        track,
        from_pct: Math.round(gesture.current.from * 100),
        to_pct: Math.round(gesture.current.to * 100),
        surface,
      });
    }
    rectRef.current = null;
    setIsScrubbing(false);
  };

  const body = (
    <div
      ref={trackRef}
      className={`overflow-hidden bg-neutral-300 dark:bg-raised transition-[height] ${trackClassName(isScrubbing)}`}
    >
      <div
        className="absolute inset-y-0 left-0 bg-neutral-400 dark:bg-line"
        style={{ width: `${buffered * 100}%` }}
      />
      <div
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-orange-500 to-pink-500"
        style={{ width: `${progress}%` }}
      />
    </div>
  );

  if (readOnly) {
    return (
      <div aria-hidden className={`pointer-events-none ${isLoading ? "animate-pulse" : ""} ${className}`}>
        {body}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label="Seek"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (!duration || !trackRef.current) return;
        rectRef.current = trackRef.current.getBoundingClientRect();
        gesture.current.from = progress / 100;
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsScrubbing(true);
        seekFromX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (isScrubbing) seekFromX(e.clientX);
      }}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={end}
      className={`cursor-pointer touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 focus-visible:ring-inset ${isLoading ? "animate-pulse" : ""} ${className}`}
    >
      {body}
    </button>
  );
};
