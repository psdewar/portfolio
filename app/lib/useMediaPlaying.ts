import { useEffect, useState, type RefObject } from "react";

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function claimPlaybackAudioSession() {
  if (typeof navigator === "undefined") return;
  const session = (navigator as AudioSessionNavigator).audioSession;
  if (session) session.type = "playback";
}

export function useMediaPlaying(ref: RefObject<HTMLMediaElement | null>) {
  const [state, setState] = useState({ playing: false, loading: false, error: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const off: Array<() => void> = [];
    const on = (type: string, fn: () => void) => {
      el.addEventListener(type, fn);
      off.push(() => el.removeEventListener(type, fn));
    };
    const idle = () => setState({ playing: false, loading: false, error: false });
    on("playing", () => setState({ playing: true, loading: false, error: false }));
    on("pause", idle);
    on("ended", idle);
    on("waiting", () => !el.paused && setState((s) => ({ ...s, loading: true })));
    on("canplay", () => setState((s) => ({ ...s, loading: false })));
    on("loadstart", () => setState((s) => ({ ...s, error: false })));
    on("error", () => setState({ playing: false, loading: false, error: true }));
    return () => off.forEach((fn) => fn());
  }, [ref]);

  return state;
}
