"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  CaretRightIcon,
  ShareFatIcon,
  WaveformIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";
import { useAudio, useAudioTime } from "app/contexts/AudioContext";
import {
  TRACK_DATA,
  STREAMING_PLATFORM_LABELS,
  type StreamingPlatform,
} from "app/data/tracks";
import { isSupporterTrack } from "app/data/supporter-config";
import { LISTEN_ORDER } from "app/data/listen-order";
import { capturePlayer } from "app/lib/player-analytics";
import { useSupporterStatus } from "app/hooks/useSupporterStatus";
import { useScrollLock } from "app/hooks/useScrollLock";
import SupportModal from "app/components/SupportModal";
import DownloadButton from "app/components/DownloadSheet";
import { SINGLE_DOWNLOAD_NET_CENTS } from "app/data/single-downloads";
import { getLyrics, getCurrentLyric } from "app/lib/lyrics";
import { PlayerRow } from "app/components/player/PlayerRow";
import { lyricTextClass } from "app/components/player/lyricSize";

const PLATFORM_ICONS: Partial<Record<StreamingPlatform, string>> = {
  spotify: "/icons/streaming/spotify.webp",
  appleMusic: "/icons/streaming/apple-music.webp",
  itunes: "/icons/streaming/itunes.webp",
  deezer: "/icons/streaming/deezer.webp",
  iheartradio: "/icons/streaming/iheartradio.webp",
};

const PlatformTile = ({ platform }: { platform: StreamingPlatform }) => {
  const url = PLATFORM_ICONS[platform];
  if (!url) return <span className="w-12 h-12 bg-neutral-800 shrink-0" />;
  return (
    <span className="relative w-12 h-12 shrink-0 bg-black">
      <Image src={url} alt="" fill sizes="48px" className="object-contain" />
    </span>
  );
};

interface Props {
  trackId: string;
  coverSrc: string;
  href?: string;
  artworkPending?: boolean;
  prevCoverSrc?: string;
  nextCoverSrc?: string;
  prevArtworkPending?: boolean;
  nextArtworkPending?: boolean;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

const COVER_BTN =
  "fixed md:absolute z-40 w-12 h-12 md:w-11 md:h-11 rounded-full bg-black/60 backdrop-blur flex items-center justify-center text-white/90 hover:text-orange-500 hover:bg-black/80 active:bg-black transition-colors cursor-pointer top-[max(1rem,calc(env(safe-area-inset-top,0px)+0.5rem))] md:top-4 before:absolute before:content-[''] before:-top-4 before:-bottom-2";

const SNAP_MS = 300;
const CLOSE_MS = 250;
const EDGE_GUARD = 20;
const TAP_SLOP = 10;

const layerTransform = (base: string, x: number) => `translateX(calc(${base} + ${x}px))`;

const LYRIC_BASE = "w-full text-left font-medium break-words";
const LYRIC_ACTIVE = `${LYRIC_BASE} text-neutral-800 dark:text-white/85`;

const OverlayLyric = ({
  trackId,
  trackData,
  showHint,
  isLoading,
}: {
  trackId: string;
  trackData?: (typeof TRACK_DATA)[number];
  showHint: boolean;
  isLoading: boolean;
}) => {
  useAudioTime();
  const { getLyricTime } = useAudio();
  const line = getCurrentLyric(trackId, getLyricTime())?.text;
  if (line && trackData?.geniusUrl) {
    return (
      <a
        href={trackData.geniusUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Read ${trackData.title} lyrics on Genius`}
        className="flex w-full items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 focus-visible:ring-inset"
      >
        <p className={`${LYRIC_ACTIVE} ${lyricTextClass(line)}`}>{line}</p>
      </a>
    );
  }
  if (line) return <p className={`${LYRIC_ACTIVE} ${lyricTextClass(line)}`}>{line}</p>;
  if (showHint) {
    return (
      <p
        className={`${LYRIC_BASE} ${lyricTextClass("Read lyrics here...")} ${
          isLoading ? "text-neutral-500 dark:text-white/40" : "text-neutral-600 dark:text-white/55"
        }`}
      >
        Read lyrics here...
      </p>
    );
  }
  if (trackData?.title) return <p className={`${LYRIC_ACTIVE} ${lyricTextClass(trackData.title)}`}>{trackData.title}</p>;
  return null;
};

export default function SingleOverlay({
  trackId,
  coverSrc,
  href,
  artworkPending,
  prevCoverSrc,
  nextCoverSrc,
  prevArtworkPending,
  nextArtworkPending,
  onClose,
  onPrev,
  onNext,
}: Props) {
  const {
    loadTrack,
    currentTrack,
    restartIfPast,
    isPlaying,
    isLoading,
    error,
    buffered,
    duration,
    toggle,
    seekTo,
  } = useAudio();
  const isSupporter = useSupporterStatus();

  useScrollLock();

  const trackData = TRACK_DATA.find((t) => t.id === trackId);
  const isCurrent = currentTrack?.id === trackId;
  const playing = isCurrent && isPlaying;
  const releaseYear = trackData?.releaseDate?.slice(0, 4);

  const isSupporterOnly = isSupporterTrack(trackId);
  const isHosted = (trackData?.source ?? "hosted") === "hosted";
  const state: "playable" | "supporterGated" | "streamOnly" = !isHosted
    ? "streamOnly"
    : isSupporterOnly && !isSupporter
      ? "supporterGated"
      : "playable";

  const [showSupportModal, setShowSupportModal] = useState(false);
  const downloadNetCents = SINGLE_DOWNLOAD_NET_CENTS[trackId];
  const previewTrack =
    state === "supporterGated" && trackData
      ? { title: trackData.title, src: `/audio/${trackId}-preview.mp3` }
      : null;

  const lyricsData = getLyrics(trackId);
  const isLoadingCurrent = isLoading && isCurrent;

  const layer = (base: string) => ({
    "data-cover-layer": base,
    ref: (el: HTMLElement | null) => {
      if (el) el.style.transform = layerTransform(base, dragXRef.current);
    },
  });

  const router = useRouter();
  const trackIdRef = useRef(trackId);
  trackIdRef.current = trackId;
  const playingId = currentTrack?.id;
  const prevPlayingId = useRef(playingId);
  useEffect(() => {
    const prev = prevPlayingId.current;
    prevPlayingId.current = playingId;
    if (!playingId || playingId === prev || playingId === trackIdRef.current) return;
    const params = new URLSearchParams(window.location.search);
    params.set("play", playingId);
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  }, [playingId, router]);

  const [coverActive, setCoverActive] = useState(false);
  const [isSnapping, setIsSnapping] = useState(false);

  const coverRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const dragXRef = useRef(0);
  const dragYRef = useRef(0);
  const maxDisplacement = useRef(0);
  const snappingRef = useRef(false);
  const closingRef = useRef(false);
  const closedRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissGesture = useRef<{ x: number; y: number; time: number; mode: "pending" | "dismiss" | "native" } | null>(null);
  const isDraggingCover = useRef(false);
  const dragLocked = useRef(false);
  const dragStartX = useRef(0);
  const dragStartY = useRef(0);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragLockTimeRef = useRef(0);
  const frozenAdjacent = useRef<{ src: string; dir: "next" | "prev"; snapping: boolean; coverReady: boolean; artworkPending?: boolean } | null>(null);

  useEffect(() => {
    if (!frozenAdjacent.current) return;
    if (frozenAdjacent.current.snapping) {
      frozenAdjacent.current.coverReady = true;
    } else {
      frozenAdjacent.current = null;
    }
  }, [coverSrc]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    [prevCoverSrc, nextCoverSrc].forEach((src) => {
      if (!src) return;
      const img = new window.Image();
      img.src = src;
    });
  }, [prevCoverSrc, nextCoverSrc]);

  useEffect(
    () => () => {
      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    [],
  );

  const frozen = frozenAdjacent.current;
  const leftSrc = frozen?.dir === "prev" ? frozen.src : prevCoverSrc;
  const rightSrc = frozen?.dir === "next" ? frozen.src : nextCoverSrc;
  const leftArtworkPending = frozen?.dir === "prev" ? frozen.artworkPending : prevArtworkPending;
  const rightArtworkPending = frozen?.dir === "next" ? frozen.artworkPending : nextArtworkPending;
  const displaySrc = !coverActive && frozen?.src ? frozen.src : coverSrc;
  const showPlaceholder = !displaySrc || !!artworkPending || (!coverActive && !!frozen?.artworkPending);

  const setCoverX = useCallback((x: number, animate: boolean) => {
    dragXRef.current = x;
    coverRef.current?.querySelectorAll<HTMLElement>("[data-cover-layer]").forEach((el) => {
      el.style.transition = animate ? `transform ${SNAP_MS}ms ease-out` : "none";
      el.style.transform = layerTransform(el.dataset.coverLayer ?? "0px", x);
    });
  }, []);

  const setCardY = useCallback((y: number, animate: boolean, ms = SNAP_MS) => {
    dragYRef.current = y;
    const card = cardRef.current;
    const scrim = scrimRef.current;
    const transition = animate ? `${ms}ms ease-out` : "none";
    if (card) {
      card.style.transition = animate ? `transform ${transition}` : "none";
      card.style.transform = y > 0 ? `translateY(${y}px)` : "";
    }
    if (scrim) {
      scrim.style.transition = animate ? `opacity ${transition}` : "none";
      scrim.style.opacity = y > 0 ? String(Math.max(0, 1 - y / window.innerHeight)) : "";
    }
  }, []);

  const finishSnap = useCallback(() => {
    if (!snappingRef.current) return;
    snappingRef.current = false;
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = null;
    if (frozenAdjacent.current) {
      if (frozenAdjacent.current.coverReady) {
        frozenAdjacent.current = null;
      } else {
        frozenAdjacent.current.snapping = false;
      }
    }
    setCoverX(0, false);
    setCardY(0, false);
    setCoverActive(false);
    setIsSnapping(false);
  }, [setCoverX, setCardY]);

  const snapTo = useCallback(
    (targetX: number, action?: () => void) => {
      if (frozenAdjacent.current) {
        frozenAdjacent.current.snapping = true;
        frozenAdjacent.current.coverReady = false;
      }
      snappingRef.current = true;
      setIsSnapping(true);
      setCoverActive(true);
      setCoverX(targetX, true);
      action?.();
      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
      snapTimerRef.current = setTimeout(finishSnap, SNAP_MS + 60);
    },
    [setCoverX, finishSnap],
  );

  const closeCard = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    onClose();
  }, [onClose]);

  const startClose = useCallback(() => {
    closingRef.current = true;
    snappingRef.current = true;
    setIsSnapping(true);
    setCardY(window.innerHeight, true, CLOSE_MS);
    closeTimerRef.current = setTimeout(closeCard, CLOSE_MS + 60);
  }, [setCardY, closeCard]);

  const skipWith = useCallback(
    (dir: 1 | -1, go?: () => void) => {
      const n = LISTEN_ORDER.length;
      const i = LISTEN_ORDER.indexOf(trackId);
      if (i >= 0) {
        capturePlayer("player_skip", {
          track: trackId,
          to_track: LISTEN_ORDER[(i + dir + n) % n],
          direction: dir === 1 ? "next" : "prev",
          surface: "overlay",
          source: "tap",
        });
      }
      go?.();
    },
    [trackId],
  );
  const goNext = useCallback(() => skipWith(1, onNext), [skipWith, onNext]);
  const goPrev = useCallback(() => skipWith(-1, onPrev), [skipWith, onPrev]);

  const triggerNext = useCallback(() => {
    if (!onNext || isSnapping) return;
    const w = coverRef.current?.clientWidth ?? 375;
    if (nextCoverSrc) frozenAdjacent.current = { src: nextCoverSrc, dir: "next", snapping: false, coverReady: false, artworkPending: nextArtworkPending };
    snapTo(-w, goNext);
  }, [goNext, onNext, nextCoverSrc, nextArtworkPending, isSnapping, snapTo]);

  const triggerPrev = useCallback(() => {
    if (!onPrev || isSnapping) return;
    if (isCurrent && restartIfPast("overlay")) return;
    const w = coverRef.current?.clientWidth ?? 375;
    if (prevCoverSrc) frozenAdjacent.current = { src: prevCoverSrc, dir: "prev", snapping: false, coverReady: false, artworkPending: prevArtworkPending };
    snapTo(w, goPrev);
  }, [goPrev, onPrev, isCurrent, restartIfPast, prevCoverSrc, prevArtworkPending, isSnapping, snapTo]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && onPrev) {
        e.preventDefault();
        triggerPrev();
      } else if (e.key === "ArrowRight" && onNext) {
        e.preventDefault();
        triggerNext();
      } else if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onPrev, onNext, onClose, triggerPrev, triggerNext]);

  const handleShare = async () => {
    if (!trackData) return;
    const shareData = {
      title: `Peyt Spencer - ${trackData.title}`,
      text: `Listen to ${trackData.title} by Peyt Spencer`,
      url: `https://peytspencer.com/${trackId}`,
    };
    if (typeof navigator === "undefined") return;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share(shareData);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareData.url);
      }
    } catch {}
  };

  const handlePlayToggle = () => {
    if (state === "supporterGated") {
      setShowSupportModal(true);
      return;
    }
    if (isCurrent) {
      toggle();
      return;
    }
    if (!trackData) return;
    loadTrack(
      {
        id: trackData.id,
        title: trackData.title,
        artist: trackData.artist,
        src: trackData.audioUrl,
        thumbnail: trackData.thumbnail,
        duration: trackData.duration,
      },
      true,
    );
  };

  const onCoverPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSnapping || e.clientX < EDGE_GUARD) return;
    isDraggingCover.current = true;
    dragLocked.current = false;
    maxDisplacement.current = 0;
    dragStartX.current = e.clientX;
    dragStartY.current = e.clientY;
  };

  const onCoverPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCover.current) return;
    const dx = e.clientX - dragStartX.current;
    const dy = e.clientY - dragStartY.current;
    maxDisplacement.current = Math.max(maxDisplacement.current, Math.hypot(dx, dy));

    if (!dragLocked.current) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        isDraggingCover.current = false;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      dragLocked.current = true;
      dragLockTimeRef.current = performance.now();
      setCoverActive(true);
    }

    const constrained =
      !onNext && dx < 0 ? Math.max(dx / 4, -40) :
      !onPrev && dx > 0 ? Math.min(dx / 4, 40) :
      dx;
    setCoverX(constrained, false);
  };

  const onCoverPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCover.current) return;
    const wasLocked = dragLocked.current;
    if (wasLocked) e.currentTarget.releasePointerCapture(e.pointerId);
    isDraggingCover.current = false;
    dragLocked.current = false;

    const x = dragXRef.current;

    if (maxDisplacement.current < TAP_SLOP) {
      if (wasLocked) {
        setCoverX(0, false);
        setCoverActive(false);
      }
      if (state === "playable") handlePlayToggle();
      return;
    }

    const w = e.currentTarget.clientWidth;
    const elapsed = Math.max(1, performance.now() - dragLockTimeRef.current);
    const velocity = Math.abs(x) / elapsed;
    const isFlick = velocity > 0.3;

    if ((x < -w * 0.15 || (isFlick && x < 0)) && onNext) {
      if (nextCoverSrc) frozenAdjacent.current = { src: nextCoverSrc, dir: "next", snapping: false, coverReady: false, artworkPending: nextArtworkPending };
      snapTo(-w, goNext);
    } else if ((x > w * 0.15 || (isFlick && x > 0)) && onPrev) {
      if (isCurrent && restartIfPast("overlay")) {
        snapTo(0);
        return;
      }
      if (prevCoverSrc) frozenAdjacent.current = { src: prevCoverSrc, dir: "prev", snapping: false, coverReady: false, artworkPending: prevArtworkPending };
      snapTo(w, goPrev);
    } else {
      snapTo(0);
    }
  };

  const onCoverPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCover.current) return;
    const wasLocked = dragLocked.current;
    if (wasLocked) e.currentTarget.releasePointerCapture(e.pointerId);
    isDraggingCover.current = false;
    dragLocked.current = false;
    if (wasLocked) snapTo(0);
  };

  const onCardTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.propertyName !== "transform") return;
    const el = e.target as HTMLElement;
    const isCard = el === e.currentTarget;
    if (closingRef.current) {
      if (isCard) closeCard();
    } else if (snappingRef.current && (isCard || el.dataset.coverLayer === "0px")) {
      finishSnap();
    }
  };

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const onStart = (e: TouchEvent) => {
      const inScrubber = (e.target as Element | null)?.closest('button[aria-label="Seek"]');
      if (inScrubber || snappingRef.current || e.touches.length !== 1) {
        dismissGesture.current = null;
        return;
      }
      const t = e.touches[0];
      dismissGesture.current = { x: t.clientX, y: t.clientY, time: performance.now(), mode: "pending" };
    };
    const onMove = (e: TouchEvent) => {
      const g = dismissGesture.current;
      if (!g || g.mode === "native") return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      const atTop = card.scrollTop <= 0;
      if (g.mode === "pending") {
        if (atTop && dy > 0 && e.cancelable) e.preventDefault();
        if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        if (dragLocked.current || !atTop || dy <= 0 || Math.abs(dy) <= Math.abs(dx)) {
          g.mode = "native";
          return;
        }
        g.mode = "dismiss";
        g.time = performance.now();
      }
      if (e.cancelable) e.preventDefault();
      setCardY(Math.max(0, dy), false);
    };
    const finish = (cancelled: boolean) => {
      const g = dismissGesture.current;
      dismissGesture.current = null;
      if (!g || g.mode !== "dismiss") return;
      const y = dragYRef.current;
      const elapsed = Math.max(1, performance.now() - g.time);
      if (!cancelled && (y > card.clientHeight * 0.2 || (y / elapsed > 0.3 && y > 10))) {
        startClose();
      } else {
        snapTo(0, () => setCardY(0, true));
      }
    };
    const onEnd = () => finish(false);
    const onCancel = () => finish(true);
    card.addEventListener("touchstart", onStart, { passive: true });
    card.addEventListener("touchmove", onMove, { passive: false });
    card.addEventListener("touchend", onEnd);
    card.addEventListener("touchcancel", onCancel);
    return () => {
      card.removeEventListener("touchstart", onStart);
      card.removeEventListener("touchmove", onMove);
      card.removeEventListener("touchend", onEnd);
      card.removeEventListener("touchcancel", onCancel);
    };
  }, [setCardY, snapTo, startClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start overflow-hidden md:justify-center md:p-4"
      onClick={onClose}
    >
      <div
        ref={scrimRef}
        aria-hidden
        className="absolute inset-0 bg-black/40 backdrop-blur-xl animate-overlay-in"
      />
      <div
        ref={cardRef}
        className="relative w-full max-h-[100dvh] overflow-y-auto overscroll-contain bg-white dark:bg-surface animate-overlay-in md:max-h-[calc(100dvh-2rem)] md:max-w-md md:rounded-2xl md:shadow-[0_20px_80px_-20px_rgba(249,115,22,0.3)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        onClick={(e) => e.stopPropagation()}
        onTransitionEnd={onCardTransitionEnd}
      >
        <button
          aria-label="Close"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className={`${COVER_BTN} right-4 before:-right-4 before:left-0`}
        >
          <CaretDownIcon className="w-5 h-5" weight="bold" />
        </button>

        <button
          aria-label="Share"
          onClick={(e) => {
            e.stopPropagation();
            handleShare();
          }}
          className={`${COVER_BTN} right-[4.5rem] md:right-[4.25rem] before:inset-x-0`}
        >
          <ShareFatIcon className="w-5 h-5" weight="bold" />
        </button>

        <div
          ref={coverRef}
          className="relative aspect-square w-full overflow-hidden"
          style={{ touchAction: "pan-y" }}
          onPointerDown={onCoverPointerDown}
          onPointerMove={onCoverPointerMove}
          onPointerUp={onCoverPointerUp}
          onPointerCancel={onCoverPointerCancel}
        >
          {(leftSrc || leftArtworkPending) && (
            leftArtworkPending ? (
              <div
                className="absolute inset-0 bg-neutral-900 flex items-center justify-center"
                {...layer("-100%")}
              >
                <WaveformIcon size={96} weight="light" className="text-neutral-700" />
              </div>
            ) : (
              <img
                src={leftSrc}
                alt=""
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover select-none"
                {...layer("-100%")}
              />
            )
          )}
          {(rightSrc || rightArtworkPending) && (
            rightArtworkPending ? (
              <div
                className="absolute inset-0 bg-neutral-900 flex items-center justify-center"
                {...layer("100%")}
              >
                <WaveformIcon size={96} weight="light" className="text-neutral-700" />
              </div>
            ) : (
              <img
                src={rightSrc}
                alt=""
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover select-none"
                {...layer("100%")}
              />
            )
          )}
          {showPlaceholder ? (
            <div
              className="absolute inset-0 bg-neutral-900 flex items-center justify-center"
              {...layer("0px")}
            >
              <WaveformIcon size={96} weight="light" className="text-neutral-700" />
            </div>
          ) : (
            <img
              src={displaySrc}
              alt={trackData ? `${trackData.artist} - ${trackData.title}` : ""}
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover select-none"
              {...layer("0px")}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/10 pointer-events-none" />
          {artworkPending && (
            <div className="absolute bottom-4 left-4 z-10 pointer-events-none">
              <span className="px-2.5 py-1 bg-black/60 backdrop-blur-sm rounded text-[11px] text-white/80 uppercase tracking-wide">
                Early Listen
              </span>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 z-10 w-full">
          <PlayerRow
            className="bg-white dark:bg-surface"
            lyricPadding="pl-5 pr-3"
            seekable={state === "playable"}
            track={trackId}
            surface="overlay"
            seekInset="inset-x-5"
            active={isCurrent}
            duration={isCurrent ? duration : 0}
            buffered={isCurrent ? buffered : 0}
            isLoading={isLoadingCurrent}
            error={error && isCurrent}
            onSeek={seekTo}
            isPlaying={playing || isLoadingCurrent}
            onToggle={handlePlayToggle}
            onPrev={onPrev ? triggerPrev : undefined}
            onNext={onNext ? triggerNext : undefined}
            playDisabled={state === "streamOnly"}
            playLabel={
              state === "streamOnly"
                ? "Not playable in app"
                : state === "supporterGated"
                  ? "Play preview"
                  : undefined
            }
          >
          <OverlayLyric
            trackId={trackId}
            trackData={trackData}
            showHint={state === "playable" && !!lyricsData}
            isLoading={isLoadingCurrent}
          />
          </PlayerRow>
        </div>

        {state !== "playable" && (
          <button
            type="button"
            onClick={() => setShowSupportModal(true)}
            className="relative block w-full text-left overflow-hidden bg-neutral-100 dark:bg-surface transition-colors group"
          >
            <span
              aria-hidden
              className="absolute inset-0 bg-gradient-to-r from-orange-500 to-pink-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            />
            <div className="relative flex items-center px-5 h-12">
              <span className="w-full justify-between inline-flex items-center gap-2 whitespace-nowrap">
                <span className="font-bebas text-2xl leading-none text-neutral-900 dark:text-white group-hover:text-white transition-colors">
                  Be my monthly{" "}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-pink-500 group-hover:text-white">
                    supporter
                  </span>
                </span>
                <CaretRightIcon
                  className="w-4 h-4 text-neutral-900 dark:text-white group-hover:text-white group-hover:translate-x-0.5 transition-all"
                  weight="bold"
                />
              </span>
            </div>
          </button>
        )}

        {downloadNetCents ? (
          <DownloadButton productId={trackId} netCents={downloadNetCents} />
        ) : null}

        {trackData?.streamingLinks?.length ? (
          <div className="flex flex-col">
            {trackData.streamingLinks.map((link, i) => (
              <Link
                key={link.platform}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ animationDelay: `${i * 45}ms` }}
                className="group/link flex items-stretch animate-streaming-in"
              >
                <PlatformTile platform={link.platform} />
                <span className="flex-1 flex items-center justify-between gap-2 px-4 bg-neutral-100 dark:bg-surface group-hover/link:bg-neutral-200 dark:group-hover/link:bg-raised transition-colors">
                  <span className="text-neutral-900 dark:text-white text-[15px] font-medium tracking-wide">
                    {STREAMING_PLATFORM_LABELS[link.platform]}
                  </span>
                  <CaretRightIcon
                    className="w-4 h-4 -mr-1 text-neutral-400 dark:text-neutral-400 group-hover/link:text-orange-500 group-hover/link:translate-x-0.5 transition-all"
                    weight="bold"
                  />
                </span>
              </Link>
            ))}
          </div>
        ) : href ? (
          <Link
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 py-4 bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 text-white font-bebas text-2xl tracking-wider transition-colors"
          >
            STREAM
            <CaretRightIcon className="w-5 h-5" weight="bold" />
          </Link>
        ) : null}
        {trackData?.label && (
          <p className="px-5 py-4 text-left text-xs text-neutral-500 dark:text-neutral-400">
            ℗ <span className="tabular-nums">{releaseYear}</span> {trackData.label}
          </p>
        )}
        <SupportModal
          open={showSupportModal}
          onOpenChange={setShowSupportModal}
          preview={previewTrack}
          source="overlay"
        />
      </div>
    </div>
  );
}
