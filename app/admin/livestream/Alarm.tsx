"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { inLiveApp } from "../../lib/live-app";
import { claimPlaybackAudioSession } from "../../lib/useMediaPlaying";
import { freshMemory, sustained, unanswered, type Problem } from "./alarmRules";
import type { PageState } from "./types";
import { helperClass, primaryButtonClass, secondaryButtonClass, textBody } from "./ui";

type WakeLock = { release: () => Promise<void> };
type Device = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLock> } };

/** `count` short, loud tones, `wait` seconds from now. */
function beep(context: AudioContext, count: number, wait = 0) {
  return Array.from({ length: count }, (_, i) => {
    const at = context.currentTime + wait + i * 0.3;
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.type = "square";
    tone.frequency.value = i % 2 ? 1320 : 880;
    level.gain.setValueAtTime(0.5, at);
    level.gain.setValueAtTime(0, at + 0.2);
    tone.connect(level).connect(context.destination);
    tone.start(at);
    tone.stop(at + 0.22);
    return tone;
  });
}

const RING_EVERY_MS = 2000;
// A sound that is starting, or gone for a blip, is not said.
const SILENT_AFTER_MS = 1500;
// Two reads missed: what is on the screen is from before the phone slept.
const STALE_MS = 35_000;
// A hidden page may be stopped whole, so these are set on the audio clock as it is hidden.
const HIDDEN_RINGS_S = [10, 30, 60, 120, 180];
// Gone longer than this is said on return.
const AWAY_MS = 30_000;
// The cameras this page has seen, so a reload does not take an earlier End for theirs.
const SEEN_KEY = "livestream-cameras-seen";

export type AlarmState = ReturnType<typeof useAlarm>;

/** One per page: what has been wrong for a while, and the sound for it when that is switched on. */
export function useAlarm(state: PageState | null, offline: boolean) {
  const [context, setContext] = useState<AudioContext | null>(null);
  // Switched on, but the phone has taken the sound: a call or another app.
  const [silent, setSilent] = useState(false);
  const [warning, setWarning] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [texts, setTexts] = useState<string[]>([]);
  const [purpose, setPurpose] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState("");
  const [away, setAway] = useState(0);
  // When the page came back from a long absence, until a read from after it has been looked at.
  const returned = useRef(0);
  const watch = useRef<(() => void) | null>(null);
  const showing = useRef(false);
  /** Called by the on air screen while it shows a show; returns what to call when it no longer does. */
  const onScreen = useCallback(() => {
    showing.current = true;
    watch.current?.();
    return () => {
      showing.current = false;
      watch.current?.();
    };
  }, []);
  const memory = useRef(freshMemory());
  const keys = useRef<string[]>([]);
  const sound = useRef<AudioContext | null>(null);
  useEffect(() => {
    try {
      memory.current.seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}");
    } catch {}
  }, []);
  const latest = useRef({ state, offline });
  useEffect(() => {
    latest.current = { state, offline };
  }, [state, offline]);
  const readAt = useRef(0);
  useEffect(() => {
    readAt.current = Date.now();
  }, [state]);

  /** Makes the sound, anew each time: an old one the phone has taken may never come back. */
  const restore = () => {
    setWarning(false);
    setFailed("");
    const Context =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return setFailed("This browser cannot make the sound.");
    // Plays with the silent switch on, where the browser allows that.
    claimPlaybackAudioSession();
    const made = new Context();
    // In the tap itself: iPhones allow sound only from there.
    made.resume().catch(() => undefined);
    beep(made, 1);
    setContext(made);
  };

  const turnOn = () => {
    memory.current.acked.clear();
    setSilent(false);
    restore();
  };

  // A computer may be the one running OBS, so it is asked about first.
  const ask = () => (window.matchMedia("(pointer: coarse)").matches ? turnOn() : setWarning(true));

  useEffect(() => {
    let rang = 0;
    const tick = setInterval(() => {
      const { state, offline } = latest.current;
      if (!state) return;
      const now = Date.now();
      // Just woken: nothing sounds until a fresh read. A hidden page keeps what it last saw.
      if (!offline && document.visibilityState === "visible" && now - readAt.current > STALE_MS) return;
      const back = !!returned.current && readAt.current >= returned.current;
      if (back) returned.current = 0;
      const found = sustained(state, offline, memory.current, now, back);
      setProblems((old) => (old.map((p) => p.text).join() === found.map((p) => p.text).join() ? old : found));
      const said = memory.current.purpose;
      setPurpose((old) => ([...old].join() === [...said].join() ? old : new Set(said)));
      const due = unanswered(found, memory.current, now);
      keys.current = due.map((p) => p.key);
      const next = sound.current ? due.map((p) => p.text) : [];
      setTexts((old) => (old.join() === next.join() ? old : next));
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(memory.current.seen));
      } catch {}
      if (sound.current && due.length && now - rang >= RING_EVERY_MS) {
        rang = now;
        sound.current.resume().catch(() => undefined);
        beep(sound.current, 3);
        navigator.vibrate?.([400, 200, 400]);
      }
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    sound.current = context;
    if (!context) return;
    let lock: WakeLock | null = null;
    let gone = false;
    const awake = async () => {
      if (document.visibilityState !== "visible") return;
      // The phone may have stopped the sound while the page was away.
      context.resume().catch(() => undefined);
      const next = await (navigator as Device).wakeLock?.request("screen").catch(() => null);
      if (gone) next?.release().catch(() => undefined);
      else lock = next ?? lock;
    };
    awake();
    document.addEventListener("visibilitychange", awake);
    let settle: number | undefined;
    const listen = () => {
      const stopped = context.state !== "running" && document.visibilityState === "visible";
      if (!stopped) {
        window.clearTimeout(settle);
        settle = undefined;
        if (context.state === "running") setSilent(false);
        return;
      }
      context.resume().catch(() => undefined);
      settle ??= window.setTimeout(() => {
        settle = undefined;
        setSilent(context.state !== "running");
      }, SILENT_AFTER_MS);
    };
    listen();
    context.addEventListener("statechange", listen);
    document.addEventListener("visibilitychange", listen);
    let rings: OscillatorNode[] = [];
    let hiddenAt = 0;
    // Whether this absence was one to warn of.
    let warned = false;
    const hush = () => {
      rings.forEach((tone) => tone.disconnect());
      rings = [];
    };
    const check = () => {
      // The phone app calls its page hidden behind the camera, and has its own handling.
      if (document.visibilityState === "visible" || !showing.current || inLiveApp()) return hush();
      if (rings.length) return;
      context.resume().catch(() => undefined);
      rings = HIDDEN_RINGS_S.flatMap((wait) => beep(context, 3, wait));
      warned = true;
    };
    const seen = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt ||= Date.now();
        return check();
      }
      const gone = hiddenAt ? Date.now() - hiddenAt : 0;
      if (gone > AWAY_MS) {
        returned.current = Date.now();
        if (warned) setAway(gone);
      }
      hiddenAt = 0;
      warned = false;
      hush();
    };
    watch.current = check;
    document.addEventListener("visibilitychange", seen);
    const off = () => {
      setAway(0);
      setContext(null);
    };
    window.addEventListener("pagehide", off);
    return () => {
      gone = true;
      sound.current = null;
      document.removeEventListener("visibilitychange", awake);
      context.removeEventListener("statechange", listen);
      document.removeEventListener("visibilitychange", listen);
      window.clearTimeout(settle);
      document.removeEventListener("visibilitychange", seen);
      watch.current = null;
      hush();
      window.removeEventListener("pagehide", off);
      lock?.release().catch(() => undefined);
      context.close().catch(() => undefined);
      navigator.vibrate?.(0);
      setTexts([]);
    };
  }, [context]);

  const gotIt = () => {
    keys.current.forEach((key) => memory.current.acked.add(key));
    keys.current = [];
    setTexts([]);
    navigator.vibrate?.(0);
  };

  /** A mute or a dark stage that is meant: that kind is quiet until it comes back. */
  const onPurpose = (key: string) => {
    memory.current.purpose.add(key.slice(0, key.lastIndexOf(":")));
    setPurpose(new Set(memory.current.purpose));
    setProblems((old) => old.filter((p) => p.key !== key));
    const text = problems.find((p) => p.key === key)?.text;
    setTexts((old) => old.filter((t) => t !== text));
    navigator.vibrate?.(0);
  };

  const turnOff = () => {
    setAway(0);
    setContext(null);
  };
  return { on: !!context, silent: !!context && silent, restore, onScreen, away, setAway, warning, setWarning, failed, problems, texts, purpose, warned: memory.current.warned, ask, turnOn, turnOff, gotIt, onPurpose };
}

/** At the top. It holds the same height with the alarm on or off, so nothing moves. */
export function AlarmTop({ alarm }: { alarm: AlarmState }) {
  const { on, silent, restore, away, setAway, warning, setWarning, failed, ask, turnOn } = alarm;
  const sounding = on && !silent;
  if (warning && !on) {
    return (
      <div className="space-y-2">
        <p className={helperClass}>If OBS runs on this computer, viewers could hear the alarm. A phone is safer.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={turnOn} className={secondaryButtonClass}>
            Turn it on here
          </button>
          <button type="button" onClick={() => setWarning(false)} className={secondaryButtonClass}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  const [count, unit] = away < 90_000 ? [Math.round(away / 1000), "seconds"] : [Math.round(away / 60_000), "minutes"];
  return (
    <div>
      {/* The button keeps its place, unseen, under whatever replaces it. */}
      <div className="grid grid-cols-[minmax(0,1fr)] [&>*]:col-start-1 [&>*]:row-start-1">
        <button type="button" onClick={silent ? restore : ask} className={`${primaryButtonClass} w-full !px-2 !py-1 [@media(orientation:landscape)_and_(min-width:480px)]:[[aria-label='On_air']_&]:!py-px text-left text-sm leading-tight [@media(orientation:landscape)_and_(min-width:480px)]:[[aria-label='On_air']_&]:text-[13px] [@media(orientation:landscape)_and_(min-width:480px)]:[[aria-label='On_air']_&]:leading-[14px] ${sounding ? "invisible" : ""}`}>
          <span className="block w-full">
            <strong className="block">
              {silent ? "Alarm has no sound." : "Alarm is off."} <span className="[@media(pointer:fine)]:hidden">Tap</span>
              <span className="hidden [@media(pointer:fine)]:inline">Click</span> to turn it on.
            </strong>
            Keep this screen visible.
          </span>
        </button>
        {sounding && !away && <p className={`self-center ${helperClass}`}>Alarm is on. Keep this screen visible.</p>}
        {sounding && !!away && (
          <div role="status" className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-sm font-semibold leading-tight [@media(orientation:landscape)_and_(min-width:480px)]:[[aria-label='On_air']_&]:text-[13px] [@media(orientation:landscape)_and_(min-width:480px)]:[[aria-label='On_air']_&]:leading-[14px] text-red-700 dark:text-red-400">
              This screen was hidden for {count} {unit} and may have missed warnings.
            </p>
            <button type="button" onClick={() => setAway(0)} className={`shrink-0 ${secondaryButtonClass} !px-2 !py-0 text-sm`}>
              Got it
            </button>
          </div>
        )}
      </div>
      {failed && !on && <p className={helperClass}>{failed}</p>}
    </div>
  );
}

/** While the sound is on: how to switch it off, and what it needs. */
export default function Alarm({ alarm, wide }: { alarm: AlarmState; wide: boolean }) {
  return (
    <div className="contents">
      <button type="button" onClick={alarm.turnOff} className={`${secondaryButtonClass} !px-2 !py-0 leading-tight ${wide ? "col-span-2" : ""}`}>
        Turn off the alarm
      </button>
      <p className={`order-1 col-span-2 ${helperClass}`}>
        Keep this page open, screen on, media volume up. iPhones do not sound it in the background.
      </p>
    </div>
  );
}

/**
 * Why it is sounding, and the button that quiets it. Over the page, so it moves nothing and is in reach
 * wherever the page is scrolled. Outside every panel that can be hidden.
 */
export function AlarmBanner({ alarm }: { alarm: AlarmState }) {
  const { texts, gotIt } = alarm;
  if (!texts.length) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-0 z-50 flex max-h-[60%] items-center gap-4 bg-red-700 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-white"
    >
      <p className={`max-h-full min-w-0 flex-1 overflow-y-auto font-semibold ${textBody}`}>{texts.join(". ")}.</p>
      <button type="button" onClick={gotIt} className={`shrink-0 ${primaryButtonClass}`}>
        Got it
      </button>
    </div>
  );
}
