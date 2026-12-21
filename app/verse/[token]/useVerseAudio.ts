"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { claimPlaybackAudioSession } from "../../lib/useMediaPlaying";

export type Source = "beat" | "orig";

const SOURCES: Source[] = ["beat", "orig"];
const FADE_SECONDS = 0.3;
const CURVE_POINTS = 128;
const START_DELAY = 0.05;
const TICK_MS = 100;
const HALF_PI = Math.PI / 2;

type Mix = { t0: number; duration: number; from: number; to: number };
type Run = {
  startCtx: number;
  offset: number;
  nodes: Record<Source, AudioBufferSourceNode>;
};

type Options = {
  token: string;
  songId: string;
  songTitle: string;
  duration: number;
};

const sourceUrl = (key: Source, token: string, songId: string) =>
  key === "beat" ? `/api/verse/${token}/beat/mp3` : `/api/audio/${songId}`;


const getContextClass = (): typeof AudioContext | undefined =>
  window.AudioContext ||
  (window as unknown as { webkitAudioContext?: typeof AudioContext })
    .webkitAudioContext;

export function useVerseAudio({ token, songId, songTitle, duration }: Options) {
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(duration);
  const [vocals, setVocals] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const gainsRef = useRef<Record<Source, GainNode> | null>(null);
  const buffersRef = useRef<Record<Source, AudioBuffer> | null>(null);
  const runRef = useRef<Run | null>(null);
  const pausedAtRef = useRef(0);
  const lengthRef = useRef(duration);
  const wantPlayRef = useRef(false);
  const retryRef = useRef<(() => void) | null>(null);
  const vocalsRef = useRef(false);
  const audibleRef = useRef<Source>("beat");
  const mixRef = useRef<Mix>({ t0: 0, duration: 0, from: 0, to: 0 });
  const dragging = useRef(false);
  const pendingSeek = useRef<number | null>(null);

  const angleAt = (now: number) => {
    const { t0, duration: span, from, to } = mixRef.current;
    if (span <= 0) return to;
    const p = Math.min(1, Math.max(0, (now - t0) / span));
    return from + (to - from) * p;
  };

  const setAudible = useCallback((target: Source, instant = false) => {
    audibleRef.current = target;
    const ctx = ctxRef.current;
    const gains = gainsRef.current;
    if (!ctx || !gains) return;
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
    const span = Math.max(0.05, (FADE_SECONDS * Math.abs(to - from)) / HALF_PI);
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
  }, []);

  const refreshAudible = useCallback(() => {
    setAudible(vocalsRef.current && buffersRef.current ? "orig" : "beat");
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

  const finish = useCallback(() => {
    stopBuffers();
    pausedAtRef.current = 0;
    setPlaying(false);
    setTime(0);
  }, [stopBuffers]);

  const startBuffers = useCallback(
    (offset: number) => {
      const ctx = ctxRef.current;
      const gains = gainsRef.current;
      const buffers = buffersRef.current;
      if (!ctx || !gains || !buffers) return;
      stopBuffers();
      const when = ctx.currentTime + START_DELAY;
      const nodes = {} as Run["nodes"];
      for (const key of SOURCES) {
        const node = ctx.createBufferSource();
        node.buffer = buffers[key];
        node.connect(gains[key]);
        node.onended = finish;
        node.start(when, offset);
        nodes[key] = node;
      }
      runRef.current = { startCtx: when, offset, nodes };
      setPlaying(true);
    },
    [stopBuffers, finish],
  );

  const tryStart = useCallback(() => {
    const ctx = ctxRef.current;
    if (
      !ctx ||
      !buffersRef.current ||
      ctx.state !== "running" ||
      !wantPlayRef.current
    )
      return;
    wantPlayRef.current = false;
    setWaiting(false);
    startBuffers(pausedAtRef.current);
  }, [startBuffers]);

  const play = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || runRef.current) return;
    wantPlayRef.current = true;
    setWaiting(true);
    ctx.resume().then(tryStart, () => {
      wantPlayRef.current = false;
      setWaiting(false);
    });
    retryRef.current?.();
  }, [tryStart]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    setWaiting(false);
    if (!runRef.current) return;
    const t = position();
    stopBuffers();
    pausedAtRef.current = t;
    setPlaying(false);
    setTime(t);
  }, [stopBuffers]);

  const seek = useCallback(
    (target: number) => {
      const t = Math.max(0, Math.min(target, lengthRef.current - 0.05));
      pausedAtRef.current = t;
      if (runRef.current) startBuffers(t);
      setTime(t);
    },
    [startBuffers],
  );

  const toggle = useCallback(() => {
    if (runRef.current || wantPlayRef.current) pause();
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

  useEffect(() => {
    claimPlaybackAudioSession();
    const ctx = new (getContextClass()!)();
    let cancelled = false;
    let abort = new AbortController();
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
    ctx.onstatechange = () => {
      if (ctx.state === "running") tryStart();
      else if (runRef.current) pause();
    };

    const load = async () => {
      retryRef.current = null;
      abort = new AbortController();
      setError(false);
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
        tryStart();
      } catch {
        if (cancelled) return;
        retryRef.current = load;
        wantPlayRef.current = false;
        setWaiting(false);
        setError(true);
      }
    };
    void load();

    return () => {
      cancelled = true;
      abort.abort();
      stopBuffers();
      ctx.onstatechange = null;
      if ("mediaSession" in navigator) {
        for (const action of ["play", "pause"] as const) {
          try {
            navigator.mediaSession.setActionHandler(action, null);
          } catch {}
        }
      }
      ctxRef.current = null;
      gainsRef.current = null;
      buffersRef.current = null;
      retryRef.current = null;
      void ctx.close().catch(() => {});
    };
  }, [token, songId, setAudible, refreshAudible, tryStart, pause, stopBuffers]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (!dragging.current) setTime(position());
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (!playing || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: songTitle,
      artist: "Peyt Spencer",
    });
    navigator.mediaSession.setActionHandler("play", play);
    navigator.mediaSession.setActionHandler("pause", pause);
  }, [playing, songTitle, play, pause]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, () => unknown>;
    w.__verseCtx = () => ctxRef.current;
    w.__verseAudio = () => {
      const gains = gainsRef.current;
      const buffers = buffersRef.current;
      const run = runRef.current;
      return {
        ready: !!buffers,
        playing: !!run,
        audible: audibleRef.current,
        beat: gains?.beat.gain.value ?? null,
        orig: gains?.orig.gain.value ?? null,
        position: position(),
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

  return {
    playing,
    waiting,
    error,
    time,
    length,
    vocals,
    toggle,
    toggleVocals,
    scrubStart,
    scrubChange,
    scrubEnd,
  };
}
