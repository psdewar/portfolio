"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  FC,
  ReactNode,
} from "react";
import posthog from "posthog-js";
import { getDevToolsState } from "./DevToolsContext";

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
  currentTime: number;
  duration: number;
  volume: number;
  isLoading: boolean;
  buffered: number;
  playlist: Track[];
}

interface AudioContextType extends AudioState {
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  toggle: () => void;
  seekTo: (time: number) => void;
  loadTrack: (track: Track, autoPlay?: boolean, arrival?: boolean) => Promise<void>;
  loadPlaylist: (tracks: Track[], startIndex?: number) => void;
  setPlaylist: (tracks: Track[]) => void;
  nextTrack: () => void;
  previousTrack: () => void;
  formatTime: (seconds: number) => string;
  getLyricTime: () => number;
}

const AudioContext = createContext<AudioContextType | null>(null);

export const useAudio = () => {
  const context = useContext(AudioContext);
  if (!context) throw new Error("useAudio must be used within an AudioProvider");
  return context;
};

let globalAudio: HTMLAudioElement | null = null;

const getGlobalAudio = () => {
  if (!globalAudio && typeof window !== "undefined") {
    globalAudio = new Audio();
    globalAudio.preload = "metadata";
  }
  return globalAudio;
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
    currentTime: 0,
    duration: 0,
    volume: 1.0,
    isLoading: false,
    buffered: 0,
    playlist: [],
  });

  const pendingReload = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const isTransitioning = useRef(false);
  const session = useRef({ id: null as string | null, started: false, arrival: false, seconds: 0, furthest: 0, last: 0, completed: false });

  const flushListen = useCallback(
    (beacon = false) => {
      const s = session.current;
      const seconds = Math.round(s.seconds);
      if (audio && s.id && seconds > 0) {
        const duration = audio.duration || 0;
        const percent = duration > 0 ? Math.min(100, Math.round((s.furthest / duration) * 100)) : 0;
        posthog.capture(
          "song_listen",
          { track: s.id, seconds, percent, completed: s.completed },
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

  useEffect(() => {
    if (!audio) return;
    let animationId: number;

    const tick = () => {
      if (!audio.paused) {
        setState((prev) => ({
          ...prev,
          currentTime: audio.currentTime,
        }));
        animationId = requestAnimationFrame(tick);
      }
    };

    const handlePlaying = () => {
      const s = session.current;
      s.last = audio.currentTime;
      if (s.id && !s.started) {
        s.started = true;
        posthog.capture("song_play", { track: s.id, autoplay: s.arrival });
      }
      setState((prev) => ({ ...prev, isPlaying: true, isLoading: false }));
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
        currentTime: audio.currentTime,
      }));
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
      if (document.visibilityState === "hidden") flushListen(true);
    };

    const handlePageHide = () => flushListen(true);

    const handleEnded = () => {
      session.current.furthest = audio.duration || session.current.furthest;
      session.current.completed = true;
      flushListen();
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
      cancelAnimationFrame(animationId);
    };

    const handleLoadedMetadata = () => {
      if (pendingSeek.current !== null) {
        audio.currentTime = pendingSeek.current;
        pendingSeek.current = null;
      }
      setState((prev) => ({
        ...prev,
        duration: audio.duration || prev.duration,
        currentTime: audio.currentTime,
      }));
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
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false, buffered: 0 }));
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
  }, [audio, flushListen]);

  const play = useCallback(async () => {
    if (!audio || !audio.src) return;
    if (pendingReload.current) {
      pendingReload.current = false;
      audio.load();
    }
    setState((prev) => ({ ...prev, isLoading: true }));
    try {
      await audio.play();
    } catch (err) {
      if ((err as DOMException)?.name !== "NotAllowedError") console.warn("Playback prevented:", err);
      session.current.arrival = false;
      isTransitioning.current = false;
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: false, loadingTrack: null }));
    }
  }, [audio]);

  const pause = useCallback(() => {
    if (!audio) return;
    if (audio.readyState < 3) {
      pendingReload.current = true;
    }
    audio.pause();
  }, [audio]);

  const stop = useCallback(() => {
    if (!audio) return;
    audio.pause();
    flushListen();
    session.current.id = null;
    audio.removeAttribute("src");
    audio.load();
    setState((prev) => ({
      ...prev,
      currentTrack: null,
      loadingTrack: null,
      isPlaying: false,
      isLoading: false,
      currentTime: 0,
      buffered: 0,
    }));
  }, [audio, flushListen]);

  const toggle = useCallback(() => {
    if (!audio) return;
    if (audio.paused) play();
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
      setState((prev) => ({ ...prev, currentTime: time }));
    },
    [audio]
  );

  const getLyricTime = useCallback(() => audio?.currentTime ?? 0, [audio]);

  const loadTrack = useCallback(
    async (track: Track, autoPlay = false, arrival = false) => {
      if (!audio) return;

      if (state.currentTrack?.id === track.id) {
        if (autoPlay && audio.paused) {
          await play();
        }
        return;
      }

      flushListen();
      session.current = { id: track.id, started: false, arrival, seconds: 0, furthest: 0, last: 0, completed: false };
      pendingSeek.current = null;
      if (autoPlay) isTransitioning.current = true;
      audio.src = buildAudioUrl(track.id);
      audio.currentTime = 0;

      setState((prev) => ({
        ...prev,
        currentTrack: track,
        loadingTrack: autoPlay ? track : null,
        isLoading: autoPlay,
        isPlaying: false,
        currentTime: 0,
        duration: track.duration || 0,
        buffered: 0,
      }));

      if (autoPlay) {
        await play();
      }
    },
    [audio, state.currentTrack?.id, play, flushListen]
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

  const nextTrack = useCallback(() => {
    if (state.playlist.length < 2) return;
    const idx = state.playlist.findIndex((t) => t.id === state.currentTrack?.id);
    const nextIdx = idx >= 0 ? (idx + 1) % state.playlist.length : 0;
    loadTrack(state.playlist[nextIdx], true);
  }, [state.playlist, state.currentTrack?.id, loadTrack]);

  const previousTrack = useCallback(() => {
    if (state.playlist.length < 2) return;
    const idx = state.playlist.findIndex((t) => t.id === state.currentTrack?.id);
    const prevIdx = idx > 0 ? idx - 1 : state.playlist.length - 1;
    loadTrack(state.playlist[prevIdx], true);
  }, [state.playlist, state.currentTrack?.id, loadTrack]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <AudioContext.Provider
      value={{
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
        formatTime,
        getLyricTime,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
};
