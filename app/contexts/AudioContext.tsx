"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  FC,
  ReactNode,
} from "react";
import posthog from "posthog-js";
import { getDevToolsState } from "./DevToolsContext";
import { isSignPath } from "../lib/route-checks";
import { capturePlayer, viewportClass, type PlayerSource, type PlayerSurface } from "../lib/player-analytics";
import { inLiveApp } from "../lib/live-app";

export interface Track {
  id: string;
  title: string;
  artist: string;
  src: string;
  thumbnail?: string;
  duration?: number;
}

interface AudioState {
  currentTrack: Track | null;
  loadingTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  volume: number;
  isLoading: boolean;
  error: boolean;
  buffered: number;
  playlist: Track[];
}

interface AudioContextType extends AudioState {
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  toggle: () => void;
  seekTo: (time: number) => void;
  loadTrack: (track: Track, autoPlay?: boolean, arrival?: boolean, radio?: boolean) => Promise<void>;
  loadPlaylist: (tracks: Track[], startIndex?: number) => void;
  setPlaylist: (tracks: Track[]) => void;
  nextTrack: () => void;
  previousTrack: () => void;
  restartIfPast: (surface: PlayerSurface) => boolean;
  formatTime: (seconds: number) => string;
  getLyricTime: () => number;
}

const AudioContext = createContext<AudioContextType | null>(null);
const AudioTimeContext = createContext(0);

export const useAudioTime = () => useContext(AudioTimeContext);

export const useAudio = () => {
  const context = useContext(AudioContext);
  if (!context) throw new Error("useAudio must be used within an AudioProvider");
  return context;
};

let globalAudio: HTMLAudioElement | null = null;

const getGlobalAudio = () => {
  // Over the phone app's camera, nothing may touch the sound.
  if (!globalAudio && typeof window !== "undefined" && !inLiveApp()) {
    globalAudio = new Audio();
    globalAudio.preload = "metadata";
  }
  return globalAudio;
};

const hasMediaSession = () => typeof navigator !== "undefined" && "mediaSession" in navigator;

const RESTART_AFTER_S = 3;

const isRadioContext = (trackId: string) => {
  const { pathname, search } = window.location;
  return new URLSearchParams(search).has("play") || pathname === `/${trackId}`;
};

const isAutoAdvanceBlocked = () => {
  const { pathname } = window.location;
  return pathname.startsWith("/fund") || isSignPath(pathname);
};

const buildAudioUrl = (trackId: string): string => {
  if (typeof window === "undefined") return `/api/audio/${trackId}`;
  const devSettings = getDevToolsState();
  const url = new URL(`/api/audio/${trackId}`, window.location.origin);
  if (devSettings.isDevMode && devSettings.useLocalAudio) {
    url.searchParams.set("local", "1");
  }
  if (devSettings.isDevMode && devSettings.simulateSlowNetwork) {
    url.searchParams.set("delay", String(devSettings.slowNetworkDelay));
  }
  return url.toString();
};

export const AudioProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const audio = getGlobalAudio();
  const [state, setState] = useState<AudioState>({
    currentTrack: null,
    loadingTrack: null,
    isPlaying: false,
    duration: 0,
    volume: 1.0,
    isLoading: false,
    error: false,
    buffered: 0,
    playlist: [],
  });
  const [currentTime, setCurrentTime] = useState(0);

  const radio = useRef(false);
  const advance = useRef<() => void>(() => {});
  const nextSource = useRef<PlayerSource>("tap");
  const playToken = useRef(0);
  const currentId = useRef<string | undefined>(undefined);
  const pendingSeek = useRef<number | null>(null);
  const isTransitioning = useRef(false);
  const session = useRef({ id: null as string | null, started: false, arrival: false, source: "tap" as PlayerSource, seconds: 0, furthest: 0, last: 0, completed: false });

  const flushListen = useCallback(
    (endedBy: string, beacon = false) => {
      const s = session.current;
      const seconds = Math.round(s.seconds);
      if (audio && s.id && seconds > 0) {
        const duration = audio.duration || 0;
        const percent = duration > 0 ? Math.min(100, Math.round((s.furthest / duration) * 100)) : 0;
        posthog.capture(
          "song_listen",
          { track: s.id, seconds, percent, completed: s.completed, ended_by: endedBy, viewport: viewportClass() },
          beacon ? { transport: "sendBeacon" } : undefined,
        );
      }
      s.seconds = 0;
      s.furthest = 0;
      s.completed = false;
      s.last = audio?.currentTime ?? 0;
    },
    [audio],
  );

  // Playback is a bare <audio> element on purpose. Routing it through Web Audio
  // (createMediaElementSource) for the visualizer left Safari silently "playing"
  // whenever its audio rendering process wedged: context state "running", element
  // advancing, no sound. Plain media elements are unaffected.

  // One thing plays at a time: a video starting pauses the song and any other video,
  // and the song starting pauses every video on the page.
  useEffect(() => {
    if (!audio) return;
    const onDocPlay = (e: Event) => {
      if (!(e.target instanceof HTMLVideoElement)) return;
      if (!audio.paused) audio.pause();
      document.querySelectorAll("video").forEach((v) => {
        if (v !== e.target && !v.paused) v.pause();
      });
    };
    const onAudioPlay = () => document.querySelectorAll("video").forEach((v) => !v.paused && v.pause());
    document.addEventListener("play", onDocPlay, true);
    audio.addEventListener("play", onAudioPlay);
    return () => {
      document.removeEventListener("play", onDocPlay, true);
      audio.removeEventListener("play", onAudioPlay);
    };
  }, [audio]);

  const syncPosition = useCallback(() => {
    if (!audio || !hasMediaSession()) return;
    const d = audio.duration;
    if (audio.readyState < 1 || !Number.isFinite(d) || d <= 0) return;
    navigator.mediaSession.setPositionState({
      duration: d,
      position: Math.min(audio.currentTime, d),
      playbackRate: audio.playbackRate || 1,
    });
  }, [audio]);

  const resetPosition = useCallback((knownDuration?: number) => {
    if (!hasMediaSession()) return;
    try {
      navigator.mediaSession.setPositionState();
    } catch {
      if (knownDuration && Number.isFinite(knownDuration) && knownDuration > 0) {
        try {
          navigator.mediaSession.setPositionState({ duration: knownDuration, position: 0, playbackRate: 1 });
        } catch {}
      }
    }
  }, []);

  useEffect(() => {
    if (!audio) return;
    let animationId: number;

    const tick = () => {
      if (!audio.paused) {
        setCurrentTime(audio.currentTime);
        animationId = requestAnimationFrame(tick);
      }
    };

    const handlePlaying = () => {
      const s = session.current;
      s.last = audio.currentTime;
      if (s.id && !s.started) {
        s.started = true;
        posthog.capture("song_play", { track: s.id, autoplay: s.arrival, source: s.source, viewport: viewportClass() });
      }
      setState((prev) => ({ ...prev, isPlaying: true, isLoading: false, error: false }));
      cancelAnimationFrame(animationId);
      animationId = requestAnimationFrame(tick);
    };

    const handleWaiting = () => {
      if (!audio.paused) setState((prev) => ({ ...prev, isLoading: true }));
    };

    const handlePause = () => {
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isLoading: isTransitioning.current,
      }));
      setCurrentTime(audio.currentTime);
      cancelAnimationFrame(animationId);
    };

    const handleTimeUpdate = () => {
      const s = session.current;
      const delta = audio.currentTime - s.last;
      if (delta > 0 && delta <= 1.5) s.seconds += delta;
      s.last = audio.currentTime;
      s.furthest = Math.max(s.furthest, audio.currentTime);
    };

    const handleSeeked = () => {
      session.current.last = audio.currentTime;
    };

    const handleHide = () => {
      if (document.visibilityState === "hidden") flushListen("close", true);
    };

    const handlePageHide = () => flushListen("close", true);

    const handleEnded = () => {
      session.current.furthest = audio.duration || session.current.furthest;
      session.current.completed = true;
      flushListen("complete");
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
      cancelAnimationFrame(animationId);
      if (radio.current && !isAutoAdvanceBlocked()) advance.current();
    };

    const handleLoadedMetadata = () => {
      if (pendingSeek.current !== null) {
        audio.currentTime = pendingSeek.current;
        pendingSeek.current = null;
      }
      setState((prev) => ({
        ...prev,
        duration: audio.duration || prev.duration,
      }));
      setCurrentTime(audio.currentTime);
      syncPosition();
    };

    const handleCanPlay = () => {
      isTransitioning.current = false;
      setState((prev) => ({ ...prev, loadingTrack: null }));
    };

    const handleProgress = () => {
      if (audio.buffered.length === 0 || !audio.duration || !isFinite(audio.duration)) return;
      const end = audio.buffered.end(audio.buffered.length - 1);
      setState((prev) => ({ ...prev, buffered: Math.min(1, end / audio.duration) }));
    };

    const handleError = () => {
      isTransitioning.current = false;
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false, error: true, buffered: 0 }));
    };

    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("seeked", handleSeeked);
    document.addEventListener("visibilitychange", handleHide);
    window.addEventListener("pagehide", handlePageHide);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("canplay", handleCanPlay);
    audio.addEventListener("progress", handleProgress);
    audio.addEventListener("error", handleError);

    if (!audio.paused) {
      animationId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(animationId);
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("seeked", handleSeeked);
      document.removeEventListener("visibilitychange", handleHide);
      window.removeEventListener("pagehide", handlePageHide);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("canplay", handleCanPlay);
      audio.removeEventListener("progress", handleProgress);
      audio.removeEventListener("error", handleError);
    };
  }, [audio, flushListen, syncPosition]);

  const play = useCallback(async () => {
    if (!audio || !audio.src) return;
    if (!audio.paused && !audio.error) return;
    if (audio.error) audio.load();
    const token = playToken.current;
    setState((prev) => ({ ...prev, isLoading: true, error: false }));
    try {
      await audio.play();
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === "AbortError" || token !== playToken.current) return;
      if (name !== "NotAllowedError") console.warn("Playback prevented:", err);
      session.current.arrival = false;
      isTransitioning.current = false;
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false, loadingTrack: null }));
    }
  }, [audio]);

  const pause = useCallback(() => {
    if (!audio) return;
    isTransitioning.current = false;
    setState((prev) => ({ ...prev, loadingTrack: null }));
    audio.pause();
  }, [audio]);

  const stop = useCallback(() => {
    if (!audio) return;
    audio.pause();
    flushListen("close");
    session.current.id = null;
    audio.removeAttribute("src");
    audio.load();
    setState((prev) => ({
      ...prev,
      currentTrack: null,
      loadingTrack: null,
      isPlaying: false,
      isLoading: false,
      error: false,
      buffered: 0,
    }));
    setCurrentTime(0);
  }, [audio, flushListen]);

  const toggle = useCallback(() => {
    if (!audio) return;
    if (audio.paused || audio.error) play();
    else pause();
  }, [audio, play, pause]);

  const seekTo = useCallback(
    (time: number) => {
      if (!audio) return;
      if (audio.readyState < 1) {
        pendingSeek.current = time;
      } else {
        audio.currentTime = time;
      }
      setCurrentTime(time);
      syncPosition();
    },
    [audio, syncPosition]
  );

  const getLyricTime = useCallback(() => audio?.currentTime ?? 0, [audio]);

  const loadTrack = useCallback(
    async (track: Track, autoPlay = false, arrival = false, isRadio?: boolean) => {
      if (!audio) return;
      radio.current = isRadio ?? isRadioContext(track.id);

      if (currentId.current === track.id) {
        if (autoPlay && (audio.paused || audio.error)) {
          await play();
        }
        return;
      }

      playToken.current++;
      flushListen("skip");
      session.current = { id: track.id, started: false, arrival, source: nextSource.current, seconds: 0, furthest: 0, last: 0, completed: false };
      pendingSeek.current = null;
      nextSource.current = "tap";
      if (autoPlay) isTransitioning.current = true;
      audio.src = buildAudioUrl(track.id);
      audio.currentTime = 0;
      resetPosition(track.duration);

      setState((prev) => ({
        ...prev,
        currentTrack: track,
        loadingTrack: autoPlay ? track : null,
        isLoading: autoPlay,
        error: false,
        isPlaying: false,
        duration: track.duration || 0,
        buffered: 0,
      }));
      setCurrentTime(0);

      if (autoPlay) {
        await play();
      }
    },
    [audio, play, flushListen, resetPosition]
  );

  const loadPlaylist = useCallback(
    (tracks: Track[], startIndex = 0) => {
      setState((prev) => ({ ...prev, playlist: tracks }));
      if (tracks[startIndex]) {
        loadTrack(tracks[startIndex], false);
      }
    },
    [loadTrack]
  );

  const setPlaylist = useCallback((tracks: Track[]) => {
    setState((prev) => ({ ...prev, playlist: tracks }));
  }, []);

  currentId.current = state.currentTrack?.id;

  const stepTrack = useCallback(
    (dir: 1 | -1, source: PlayerSource) => {
      const { playlist, currentTrack } = state;
      if (playlist.length < 2) return null;
      const idx = playlist.findIndex((t) => t.id === currentTrack?.id);
      const n = playlist.length;
      const target = playlist[dir === 1 ? (idx >= 0 ? (idx + 1) % n : 0) : idx > 0 ? idx - 1 : n - 1];
      nextSource.current = source;
      loadTrack(target, true, false, true);
      return target.id;
    },
    [state.playlist, state.currentTrack?.id, loadTrack],
  );

  const restartIfPast = useCallback(
    (surface: PlayerSurface) => {
      const id = state.currentTrack?.id;
      if (!audio || !id || audio.currentTime <= RESTART_AFTER_S) return false;
      const d = audio.duration;
      if (d > 0) {
        capturePlayer("player_seek", { track: id, from_pct: Math.round((audio.currentTime / d) * 100), to_pct: 0, surface });
      }
      seekTo(0);
      return true;
    },
    [audio, state.currentTrack?.id, seekTo],
  );

  const skip = useCallback(
    (dir: 1 | -1, surface: PlayerSurface, source: PlayerSource) => {
      if (dir === -1 && restartIfPast(surface)) return;
      const from = state.currentTrack?.id;
      const to = stepTrack(dir, source);
      if (from && to) {
        capturePlayer("player_skip", { track: from, to_track: to, direction: dir === 1 ? "next" : "prev", surface, source });
      }
    },
    [state.currentTrack?.id, stepTrack, restartIfPast],
  );

  const nextTrack = useCallback(() => skip(1, "mini", "tap"), [skip]);
  const previousTrack = useCallback(() => skip(-1, "mini", "tap"), [skip]);

  advance.current = () => {
    const from = state.currentTrack?.id;
    const to = stepTrack(1, "auto");
    if (from && to) capturePlayer("player_auto_advance", { track: from, to_track: to });
  };

  useEffect(() => {
    if (!hasMediaSession()) return;
    const t = state.currentTrack;
    navigator.mediaSession.metadata = t
      ? new MediaMetadata({
          title: t.title,
          artist: t.artist,
          artwork: t.thumbnail ? [{ src: new URL(t.thumbnail, window.location.origin).href, sizes: "512x512" }] : [],
        })
      : null;
  }, [state.currentTrack]);

  useEffect(() => {
    if (!hasMediaSession()) return;
    navigator.mediaSession.playbackState = state.currentTrack ? (state.isPlaying ? "playing" : "paused") : "none";
    syncPosition();
  }, [state.isPlaying, state.currentTrack, syncPosition]);

  useEffect(() => {
    if (!hasMediaSession()) return;
    const ms = navigator.mediaSession;
    const track = () => state.currentTrack?.id ?? "";
    const act = (action: string) => capturePlayer("player_lockscreen_action", { action, track: track() });
    const canStep = radio.current && state.playlist.length > 1;
    ms.setActionHandler("play", () => {
      act("play");
      void play();
    });
    ms.setActionHandler("pause", () => {
      act("pause");
      pause();
    });
    ms.setActionHandler(
      "previoustrack",
      canStep
        ? () => {
            act("prev");
            skip(-1, "lockscreen", "lockscreen");
          }
        : null,
    );
    ms.setActionHandler(
      "nexttrack",
      canStep
        ? () => {
            act("next");
            skip(1, "lockscreen", "lockscreen");
          }
        : null,
    );
    ms.setActionHandler("seekforward", null);
    ms.setActionHandler("seekbackward", null);
    ms.setActionHandler("seekto", (d) => {
      if (d.seekTime == null || !audio) return;
      act("seek");
      if (audio.duration > 0) {
        capturePlayer("player_seek", {
          track: track(),
          from_pct: Math.round((audio.currentTime / audio.duration) * 100),
          to_pct: Math.round((d.seekTime / audio.duration) * 100),
          surface: "lockscreen",
        });
      }
      if (d.fastSeek && audio.readyState >= 1 && typeof audio.fastSeek === "function") {
        audio.fastSeek(d.seekTime);
        setCurrentTime(d.seekTime);
        syncPosition();
      } else {
        seekTo(d.seekTime);
      }
    });
    return () => {
      (["play", "pause", "previoustrack", "nexttrack", "seekto", "seekforward", "seekbackward"] as const).forEach((a) => ms.setActionHandler(a, null));
    };
  }, [audio, play, pause, skip, seekTo, syncPosition, state.playlist.length, state.currentTrack?.id]);

  const formatTime = useCallback((seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      play,
      pause,
      stop,
      toggle,
      seekTo,
      loadTrack,
      loadPlaylist,
      setPlaylist,
      nextTrack,
      previousTrack,
      restartIfPast,
      formatTime,
      getLyricTime,
    }),
    [state, play, pause, stop, toggle, seekTo, loadTrack, loadPlaylist, setPlaylist, nextTrack, previousTrack, restartIfPast, formatTime, getLyricTime],
  );

  return (
    <AudioContext.Provider value={value}>
      <AudioTimeContext.Provider value={currentTime}>{children}</AudioTimeContext.Provider>
    </AudioContext.Provider>
  );
};
