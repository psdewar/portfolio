"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { PlayIcon } from "@phosphor-icons/react";
import { getVideoMetadata } from "../lib/videos.config";
import { originalOnError, posterSrc, retryBroken } from "../lib/posterSrc";
import { feedClipFor, type ClipFeedHandle, type FeedClip } from "./ClipFeed";
import ClipFeedDialog from "./ClipFeedDialog";
import type { FeedEndSpec } from "./feedEnds";
import { useBleed } from "../lib/useBleed";
import { canPlayInline } from "../lib/inlineVideo";

export interface EnergyVideosHandle {
  silence: () => void;
}

const GAP = 12;
const VIEWER_ID = "__viewer";

export const CLIP_MIN_H = 280;
function stepOf(el: HTMLElement) {
  const first = el.firstElementChild as HTMLElement | null;
  return first ? first.clientWidth + GAP : el.clientWidth;
}

function playIgnoringAbort(el: HTMLVideoElement) {
  el.play().catch((err) => {
    if (err.name !== "AbortError") throw err;
  });
}

const EnergyVideos = forwardRef<EnergyVideosHandle, {
  title?: string;
  videoIds: string[];
  className?: string;
  fitHeight?: boolean;
  flush?: boolean;
  inset?: number;
  underLeft?: boolean;
  expandOnPlay?: boolean;
  bleed?: boolean;
  end?: FeedEndSpec;
  onLoudPlay?: () => void;
  onLoudEnd?: () => void;
}>(function EnergyVideos(
  {
    title,
    videoIds,
    className,
    fitHeight = false,
    flush = false,
    inset = 0,
    underLeft = false,
    expandOnPlay = false,
    bleed = false,
    end,
    onLoudPlay,
    onLoudEnd,
  },
  outerRef,
) {
  const ref = useRef<HTMLDivElement>(null);
  useBleed(ref, bleed);
  const players = useRef<Map<string, HTMLVideoElement>>(new Map());
  const [entered, setEntered] = useState(false);
  useLayoutEffect(() => {
    if (!fitHeight) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setEntered(true);
      return;
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [fitHeight]);
  const [canLeft, setCanLeft] = useState(false);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const [ready, setReady] = useState<Set<string>>(new Set());
  const loudClipRef = useRef<string | null>(null);
  const [viewer, setViewer] = useState<{ index: number; time: number } | null>(null);
  const viewerFeedRef = useRef<ClipFeedHandle>(null);
  const viewerTrigger = useRef<HTMLElement | null>(null);

  useImperativeHandle(outerRef, () => ({
    silence: () => {
      const id = loudClipRef.current;
      if (!id) return;
      if (id === VIEWER_ID) {
        viewerFeedRef.current?.silence();
        return;
      }
      const el = players.current.get(id);
      if (el) el.muted = true;
    },
  }), []);

  const onLoudEndRef = useRef(onLoudEnd);
  useEffect(() => {
    onLoudEndRef.current = onLoudEnd;
  }, [onLoudEnd]);
  useEffect(() => {
    return () => {
      if (loudClipRef.current) onLoudEndRef.current?.();
    };
  }, []);

  const clips = videoIds
    .map((id) => {
      const meta = getVideoMetadata(id);
      return meta ? { id, ...meta } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c);

  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settled = useRef(0);

  const indexOf = useCallback(
    (el: HTMLElement) => {
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      const idx = atEnd ? clips.length - 1 : Math.round(el.scrollLeft / stepOf(el));
      return Math.min(clips.length - 1, Math.max(0, idx));
    },
    [clips.length],
  );

  const sync = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setActive(indexOf(el));
  }, [indexOf]);

  useEffect(() => {
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [sync]);

  useEffect(() => {
    if (!fitHeight) return;
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitHeight, sync]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.energyCard;
          if (!id || loudClipRef.current !== id) continue;
          if (entry.intersectionRatio < 0.5) {
            const el = players.current.get(id);
            if (el) el.muted = true;
          }
        }
      },
      { root, threshold: [0, 0.5] },
    );
    root.querySelectorAll<HTMLElement>("[data-energy-card]").forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [clips.length]);

  const playSilently = (id: string) => {
    const el = players.current.get(id);
    if (!el || !canPlayInline()) return;
    el.muted = true;
    playIgnoringAbort(el);
  };
  const setViewerLoud = useCallback(
    (on: boolean) => {
      if (on) {
        if (loudClipRef.current === VIEWER_ID) return;
        loudClipRef.current = VIEWER_ID;
        onLoudPlay?.();
      } else if (loudClipRef.current === VIEWER_ID) {
        loudClipRef.current = null;
        onLoudEnd?.();
      }
    },
    [onLoudPlay, onLoudEnd],
  );
  const openViewer = (index: number, trigger: HTMLElement) => {
    const el = players.current.get(clips[index].id);
    viewerTrigger.current = trigger;
    setViewer({ index, time: el?.currentTime ?? 0 });
  };
  const closeViewer = () => {
    setViewerLoud(false);
    setViewer(null);
  };
  const playWithSound = (id: string) => {
    const el = players.current.get(id);
    if (!el) return;
    el.muted = false;
    playIgnoringAbort(el);
  };

  const onStripScroll = () => {
    sync();
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const idx = indexOf(el);
      if (idx === settled.current) return;
      settled.current = idx;
      const clip = clips[idx];
      if (clip && !fitHeight) playSilently(clip.id);
    }, 160);
  };

  function handleVideoPlay(id: string, el: HTMLVideoElement) {
    setPlaying(id);
    if (!el.muted) {
      loudClipRef.current = id;
      onLoudPlay?.();
    }
    players.current.forEach((p, pid) => {
      if (pid !== id) {
        p.pause();
        p.currentTime = 0;
      }
    });
  }
  function handleLoudEndFor(id: string) {
    if (loudClipRef.current !== id) return;
    loudClipRef.current = null;
    onLoudEnd?.();
  }

  if (!clips.length) return null;

  return (
    <div
      className={`flex flex-col min-h-0 ${
        fitHeight ? `transition-transform duration-700 ease-out ${entered ? "translate-x-0" : "translate-x-[140px]"}` : ""
      } ${className ?? ""}`}
    >
      {title && (
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-xs text-neutral-400 uppercase tracking-wider">{title}</h3>
          {clips.length > 1 && (
            <div className="flex items-center gap-1" aria-hidden>
              {clips.map((clip, i) => (
                <span
                  key={clip.id}
                  className={`h-1.5 w-1.5 rounded-full transition-colors ${
                    i === active ? "bg-neutral-500 dark:bg-neutral-300" : "bg-neutral-300 dark:bg-line"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div className={`relative ${fitHeight ? "flex-1 min-h-0" : ""} ${bleed ? "[container-type:inline-size]" : ""}`}>
        <div
          ref={ref}
          onScroll={onStripScroll}
          style={inset ? { paddingInlineStart: inset, scrollPaddingInline: inset } : undefined}
          className={`flex ${flush ? "gap-0" : "gap-3"} overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            fitHeight ? "h-full" : "pb-2"
          } ${bleed ? "ml-[calc(var(--gl,0px)*-1)] mr-[calc(var(--gr,0px)*-1)] pl-[var(--gl,0px)] pr-[var(--gr,0px)] scroll-pl-[var(--gl,0px)]" : ""}`}
        >
          {clips.map((clip, i) => (
            <div
              key={clip.id}
              data-energy-card={clip.id}
              className={`group relative bg-black overflow-hidden ${
                fitHeight && i === clips.length - 1 ? "snap-end" : "snap-start"
              } shrink-0 ${fitHeight ? "h-full" : "w-[300px] max-w-[78vw]"}`}
              style={{ aspectRatio: "9 / 16", minHeight: CLIP_MIN_H }}
            >
              {clip.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={retryBroken}
                  onError={originalOnError(clip.thumbnail)}
                  src={posterSrc(clip.thumbnail, 1080)}
                  loading="lazy"
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-[400ms] ease-out group-hover:scale-[1.03]"
                />
              )}
              <video
                ref={(el) => {
                  if (el) players.current.set(clip.id, el);
                  else players.current.delete(clip.id);
                }}
                src={clip.src}
                poster={playing === clip.id && clip.thumbnail ? posterSrc(clip.thumbnail, 1080) : undefined}
                className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-200 ${
                  playing === clip.id && ready.has(clip.id) ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
                controls={playing === clip.id}
                playsInline
                loop
                preload="none"
                onPlay={(e) => handleVideoPlay(clip.id, e.currentTarget)}
                onPlaying={() => setReady((s) => (s.has(clip.id) ? s : new Set(s).add(clip.id)))}
                onPause={() => handleLoudEndFor(clip.id)}
                onEnded={() => handleLoudEndFor(clip.id)}
                onVolumeChange={(e) => {
                  const el = e.currentTarget;
                  if (el.paused) return;
                  if (el.muted && loudClipRef.current === clip.id) {
                    handleLoudEndFor(clip.id);
                  } else if (!el.muted && loudClipRef.current !== clip.id) {
                    loudClipRef.current = clip.id;
                    onLoudPlay?.();
                  }
                }}
              />
              {playing !== clip.id && (
                <button
                  type="button"
                  onClick={(e) => (expandOnPlay ? openViewer(i, e.currentTarget) : playWithSound(clip.id))}
                  aria-label={clip.title ? `Play ${clip.title}` : "Play clip"}
                  className="absolute inset-0"
                >
                  <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.6)_0%,rgba(0,0,0,0)_46%)]" />
                  <span className="absolute left-1/2 top-1/2 flex h-[62px] w-[62px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white transition-[background-color,border-color,transform] duration-200 group-hover:scale-[1.06] group-hover:border-[#d4a553] group-hover:bg-[#d4a553]">
                    <PlayIcon size={28} weight="fill" className="ml-[3px]" />
                  </span>
                </button>
              )}
            </div>
          ))}
          {inset > 0 && <div aria-hidden className={`shrink-0 ${flush ? "" : "-ml-3"}`} style={{ width: inset }} />}
          {!fitHeight && <div aria-hidden className="shrink-0 w-[min(calc(100%-312px),320px)]" />}
        </div>

        {fitHeight && underLeft && canLeft && (
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/20 to-transparent" />
        )}

      </div>
      {viewer && (
        <ClipFeedDialog
          clips={clips.map((c) => feedClipFor(c.id)).filter((c): c is FeedClip => !!c)}
          startIndex={viewer.index}
          startTime={viewer.time}
          feedRef={viewerFeedRef}
          trigger={viewerTrigger.current}
          onLoud={setViewerLoud}
          end={end}
          onClose={closeViewer}
        />
      )}
    </div>
  );
});

export default EnergyVideos;
