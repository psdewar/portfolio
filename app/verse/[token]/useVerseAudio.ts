"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Source = "beat" | "orig";

const SOURCES: Source[] = ["beat", "orig"];
const FADE_SECONDS = 0.3;
const CURVE_POINTS = 128;
const START_DELAY = 0.05;
const TICK_MS = 100;
const SYNC_TOLERANCE = 0.04;
const HALF_PI = Math.PI / 2;

type Mode = "buffers" | "elements";
type Mix = { t0: number; duration: number; from: number; to: number };
type Run = {
  startCtx: number;
  offset: number;
  nodes: Record<Source, AudioBufferSourceNode>;
  starts: Record<Source, { when: number; offset: number }>;
};

type Options = {
  token: string;
  songId: string;
  songTitle: string;
  duration: number;
};

const sourceUrl = (key: Source, token: string, songId: string) =>
  key === "beat" ? `/api/verse/${token}/beat/mp3` : `/api/audio/${songId}`;

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

const silentWav = () => {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
};

const getContextClass = (): typeof AudioContext | undefined =>
  window.AudioContext ||
  (window as unknown as { webkitAudioContext?: typeof AudioContext })
    .webkitAudioContext;

export function useVerseAudio({ token, songId, songTitle, duration }: Options) {
  const [mode, setMode] = useState<Mode>("buffers");
  const modeRef = useRef<Mode>("buffers");
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(duration);
  const [vocals, setVocals] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const gainsRef = useRef<Record<Source, GainNode> | null>(null);
  const buffersRef = useRef<Record<Source, AudioBuffer> | null>(null);
  const runRef = useRef<Run | null>(null);
  const genRef = useRef(0);
  const pausedAtRef = useRef(0);
  const lengthRef = useRef(duration);
  const wantPlayRef = useRef(false);
  const playOnElementsRef = useRef(false);
  const vocalsRef = useRef(false);
  const audibleRef = useRef<Source>("beat");
  const mixRef = useRef<Mix>({ t0: 0, duration: 0, from: 0, to: 0 });
  const keepAliveRef = useRef<HTMLAudioElement | null>(null);
  const dragging = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const beatRef = useRef<HTMLAudioElement>(null);
  const origRef = useRef<HTMLAudioElement>(null);

  const elements = useCallback(
    () => [beatRef.current, origRef.current] as const,
    [],
  );

  const syncMute = useCallback(() => {
    const [beat, orig] = elements();
    if (!beat || !orig) return;
    const connected = !!gainsRef.current && modeRef.current === "elements";
    beat.muted = !connected && audibleRef.current !== "beat";
    orig.muted = !connected && audibleRef.current !== "orig";
  }, [elements]);

  const angleAt = (now: number) => {
    const { t0, duration: span, from, to } = mixRef.current;
    if (span <= 0) return to;
    const p = Math.min(1, Math.max(0, (now - t0) / span));
    return from + (to - from) * p;
  };

  const setAudible = useCallback(
    (target: Source, instant = false) => {
      audibleRef.current = target;
      const ctx = ctxRef.current;
      const gains = gainsRef.current;
      if (!ctx || !gains) {
        syncMute();
        return;
      }
      const now = ctx.currentTime;
      const to = target === "orig" ? HALF_PI : 0;
      if (!instant && mixRef.current.to === to) return;
      const from = angleAt(now);
      const beat = gains.beat.gain;
      const orig = gains.orig.gain;
      beat.cancelScheduledValues(now);
      orig.cancelScheduledValues(now);
      if (instant || from === to) {
        beat.setValueAtTime(Math.cos(to), now);
        orig.setValueAtTime(Math.sin(to), now);
        mixRef.current = { t0: now, duration: 0, from: to, to };
        return;
      }
      const span = Math.max(
        0.05,
        (FADE_SECONDS * Math.abs(to - from)) / HALF_PI,
      );
      const start = now + 0.001;
      const beatCurve = new Float32Array(CURVE_POINTS);
      const origCurve = new Float32Array(CURVE_POINTS);
      for (let i = 0; i < CURVE_POINTS; i++) {
        const angle = from + ((to - from) * i) / (CURVE_POINTS - 1);
        beatCurve[i] = Math.cos(angle);
        origCurve[i] = Math.sin(angle);
      }
      beat.setValueAtTime(Math.cos(from), now);
      orig.setValueAtTime(Math.sin(from), now);
      beat.setValueCurveAtTime(beatCurve, start, span);
      orig.setValueCurveAtTime(origCurve, start, span);
      mixRef.current = { t0: start, duration: span, from, to };
    },
    [syncMute],
  );

  const refreshAudible = useCallback(() => {
    let ready: boolean;
    if (modeRef.current === "buffers") {
      ready = !!buffersRef.current;
    } else {
      const orig = origRef.current;
      ready = !!orig && orig.readyState >= 3 && !orig.error;
    }
    setAudible(vocalsRef.current && ready ? "orig" : "beat");
  }, [setAudible]);

  const position = () => {
    const run = runRef.current;
    const ctx = ctxRef.current;
    if (!run || !ctx) return pausedAtRef.current;
    return Math.min(
      lengthRef.current,
      run.offset + Math.max(0, ctx.currentTime - run.startCtx),
    );
  };

  const stopBuffers = useCallback(() => {
    const run = runRef.current;
    if (!run) return;
    genRef.current++;
    runRef.current = null;
    for (const key of SOURCES) {
      const node = run.nodes[key];
      node.onended = null;
      try {
        node.stop();
      } catch {}
      node.disconnect();
    }
  }, []);

  const releaseKeepAlive = useCallback(() => {
    const el = keepAliveRef.current;
    if (!el) return;
    keepAliveRef.current = null;
    el.pause();
    el.removeAttribute("src");
    el.load();
  }, []);

  const finish = useCallback(() => {
    stopBuffers();
    pausedAtRef.current = 0;
    setPlaying(false);
    setTime(0);
    releaseKeepAlive();
  }, [stopBuffers, releaseKeepAlive]);

  const startBuffers = useCallback(
    (offset: number) => {
      const ctx = ctxRef.current;
      const gains = gainsRef.current;
      const buffers = buffersRef.current;
      if (!ctx || !gains || !buffers) return;
      stopBuffers();
      const gen = ++genRef.current;
      const when = ctx.currentTime + START_DELAY;
      const nodes = {} as Run["nodes"];
      const starts = {} as Run["starts"];
      for (const key of SOURCES) {
        const node = ctx.createBufferSource();
        node.buffer = buffers[key];
        node.connect(gains[key]);
        node.onended = () => {
          if (genRef.current === gen) finish();
        };
        node.start(when, offset);
        nodes[key] = node;
        starts[key] = { when, offset };
      }
      runRef.current = { startCtx: when, offset, nodes, starts };
      setPlaying(true);
    },
    [stopBuffers, finish],
  );

  const claimPlaybackSession = useCallback(() => {
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) {
      session.type = "playback";
      return;
    }
    if (keepAliveRef.current) return;
    const el = new Audio(silentWav());
    el.loop = true;
    keepAliveRef.current = el;
    void el.play().catch(() => {});
  }, []);

  const play = useCallback(() => {
    const ctx = ctxRef.current;
    if (modeRef.current === "buffers") claimPlaybackSession();
    if (modeRef.current === "buffers") {
      if (!ctx) return;
      void ctx.resume().catch(() => {});
      if (!buffersRef.current) {
        wantPlayRef.current = true;
        setWaiting(true);
        return;
      }
      startBuffers(pausedAtRef.current);
      return;
    }
    void ctx?.resume().catch(() => {});
    for (const el of elements()) void el?.play().catch(() => {});
  }, [elements, startBuffers, claimPlaybackSession]);

  const pause = useCallback(() => {
    if (modeRef.current === "buffers") {
      wantPlayRef.current = false;
      setWaiting(false);
      releaseKeepAlive();
      if (!runRef.current) return;
      const t = position();
      stopBuffers();
      pausedAtRef.current = t;
      setPlaying(false);
      setTime(t);
      return;
    }
    for (const el of elements()) el?.pause();
  }, [elements, stopBuffers, releaseKeepAlive]);

  const seek = useCallback(
    (target: number) => {
      const t = Math.max(0, Math.min(target, lengthRef.current - 0.05));
      if (modeRef.current === "buffers") {
        pausedAtRef.current = t;
        if (runRef.current) startBuffers(t);
        setTime(t);
        return;
      }
      for (const el of elements()) if (el) el.currentTime = t;
    },
    [elements, startBuffers],
  );

  const isOn = () =>
    modeRef.current === "buffers"
      ? !!runRef.current || wantPlayRef.current
      : !!beatRef.current && !beatRef.current.paused;

  const toggle = useCallback(() => {
    if (isOn()) pause();
    else play();
  }, [play, pause]);

  const toggleVocals = useCallback(() => {
    const next = !vocalsRef.current;
    vocalsRef.current = next;
    setVocals(next);
    refreshAudible();
  }, [refreshAudible]);

  const scrubStart = useCallback(() => {
    dragging.current = true;
  }, []);

  const scrubChange = useCallback(
    (t: number) => {
      setTime(t);
      if (dragging.current) pendingSeek.current = t;
      else seek(t);
    },
    [seek],
  );

  const scrubEnd = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    const t = pendingSeek.current;
    pendingSeek.current = null;
    if (t !== null) seek(t);
  }, [seek]);

  const api = useRef({ play, pause, seek });
  useEffect(() => {
    api.current = { play, pause, seek };
  });

  useEffect(() => {
    const Ctx = getContextClass();
    let ctx: AudioContext;
    try {
      if (!Ctx) throw new Error("no audio context");
      ctx = new Ctx();
    } catch {
      modeRef.current = "elements";
      setMode("elements");
      return;
    }
    let cancelled = false;
    const abort = new AbortController();
    ctxRef.current = ctx;
    const gains = {} as Record<Source, GainNode>;
    for (const key of SOURCES) {
      gains[key] = ctx.createGain();
      gains[key].gain.value = key === "beat" ? 1 : 0;
      gains[key].connect(ctx.destination);
    }
    gainsRef.current = gains;
    mixRef.current = { t0: 0, duration: 0, from: 0, to: 0 };
    setAudible(audibleRef.current, true);

    const fallBack = () => {
      if (cancelled) return;
      modeRef.current = "elements";
      setMode("elements");
      setWaiting(false);
      if (wantPlayRef.current) {
        wantPlayRef.current = false;
        playOnElementsRef.current = true;
      }
    };

    void (async () => {
      try {
        const [beat, orig] = await Promise.all(
          SOURCES.map(async (key) => {
            const response = await fetch(sourceUrl(key, token, songId), {
              signal: abort.signal,
            });
            if (!response.ok) throw new Error(String(response.status));
            return ctx.decodeAudioData(await response.arrayBuffer());
          }),
        );
        if (cancelled) return;
        buffersRef.current = { beat, orig };
        lengthRef.current = beat.duration;
        setLength(beat.duration);
        refreshAudible();
        if (wantPlayRef.current) {
          wantPlayRef.current = false;
          setWaiting(false);
          startBuffers(pausedAtRef.current);
        }
      } catch {
        fallBack();
      }
    })();

    return () => {
      cancelled = true;
      abort.abort();
      stopBuffers();
      releaseKeepAlive();
      if ("mediaSession" in navigator) {
        for (const action of ["play", "pause", "seekto"] as const) {
          try {
            navigator.mediaSession.setActionHandler(action, null);
          } catch {}
        }
      }
      ctxRef.current = null;
      gainsRef.current = null;
      buffersRef.current = null;
      void ctx.close().catch(() => {});
    };
  }, [
    token,
    songId,
    setAudible,
    refreshAudible,
    startBuffers,
    stopBuffers,
    releaseKeepAlive,
  ]);

  useEffect(() => {
    if (mode !== "elements") return;
    const ctx = ctxRef.current;
    const gains = gainsRef.current;
    const [beat, orig] = elements();
    if (!ctx || !gains || !beat || !orig) {
      gainsRef.current = null;
      syncMute();
      return;
    }
    try {
      ctx.createMediaElementSource(beat).connect(gains.beat);
      ctx.createMediaElementSource(orig).connect(gains.orig);
      beat.muted = false;
      orig.muted = false;
      setAudible(audibleRef.current, true);
    } catch {
      gainsRef.current = null;
      syncMute();
    }
    if (playOnElementsRef.current) {
      playOnElementsRef.current = false;
      api.current.play();
    }
  }, [mode, elements, setAudible, syncMute]);

  useEffect(() => {
    if (!playing || mode !== "buffers") return;
    const id = window.setInterval(() => {
      if (!dragging.current) setTime(position());
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, mode]);

  useEffect(() => {
    if (!playing || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: songTitle,
      artist: "Peyt Spencer",
    });
    navigator.mediaSession.setActionHandler("play", () => api.current.play());
    navigator.mediaSession.setActionHandler("pause", () => api.current.pause());
    try {
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") api.current.seek(d.seekTime);
      });
    } catch {}
  }, [playing, songTitle]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __verseAudio: () => unknown }).__verseAudio =
      () => {
        const gains = gainsRef.current;
        const buffers = buffersRef.current;
        const run = runRef.current;
        return {
          mode: modeRef.current,
          ready: !!buffers,
          playing: !!run,
          audible: audibleRef.current,
          beat: gains?.beat.gain.value ?? null,
          orig: gains?.orig.gain.value ?? null,
          position: position(),
          starts: run?.starts ?? null,
          samples: buffers
            ? { beat: buffers.beat.length, orig: buffers.orig.length }
            : null,
          channels: buffers
            ? {
                beat: buffers.beat.numberOfChannels,
                orig: buffers.orig.numberOfChannels,
              }
            : null,
          sampleRate: buffers?.beat.sampleRate ?? null,
          memoryBytes: buffers
            ? (buffers.beat.length * buffers.beat.numberOfChannels +
                buffers.orig.length * buffers.orig.numberOfChannels) *
              4
            : 0,
        };
      };
  }, []);

  const elementProps = (key: Source) => {
    if (mode !== "elements") return null;
    const other = () => (key === "beat" ? origRef.current : beatRef.current);
    return {
      ref: key === "beat" ? beatRef : origRef,
      src: sourceUrl(key, token, songId),
      preload: "auto" as const,
      onTimeUpdate: (e: React.SyntheticEvent<HTMLAudioElement>) => {
        if (audibleRef.current !== key) return;
        const audible = e.currentTarget;
        if (!dragging.current) setTime(audible.currentTime);
        const el = other();
        if (!el) return;
        if (
          !el.seeking &&
          Math.abs(el.currentTime - audible.currentTime) > SYNC_TOLERANCE
        ) {
          el.currentTime = audible.currentTime;
        }
        if (!audible.paused && el.paused && !el.ended) {
          void el.play().catch(() => {});
        }
      },
      onSeeking: (e: React.SyntheticEvent<HTMLAudioElement>) => {
        const el = e.currentTarget;
        const peer = other();
        if (peer && Math.abs(peer.currentTime - el.currentTime) > 0.25) {
          peer.currentTime = el.currentTime;
        }
        if (audibleRef.current === key) setTime(el.currentTime);
      },
      onEnded: () => {
        if (audibleRef.current !== key) return;
        for (const el of elements()) {
          el?.pause();
          if (el) el.currentTime = 0;
        }
        setTime(0);
      },
      ...(key === "beat"
        ? {
            onPlay: () => setPlaying(true),
            onPause: () => setPlaying(false),
            onLoadedMetadata: (e: React.SyntheticEvent<HTMLAudioElement>) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d)) {
                lengthRef.current = d;
                setLength(d);
              }
            },
          }
        : {
            onCanPlay: refreshAudible,
            onWaiting: refreshAudible,
            onStalled: refreshAudible,
            onEmptied: refreshAudible,
            onError: refreshAudible,
          }),
    };
  };

  return {
    mode,
    playing,
    waiting,
    time,
    length,
    vocals,
    toggle,
    toggleVocals,
    scrubStart,
    scrubChange,
    scrubEnd,
    elementProps,
  };
}
