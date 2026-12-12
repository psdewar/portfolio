"use client";

import { useEffect, useLayoutEffect } from "react";
import { scrollToId } from "./scrollToId";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function HashScroll() {
  useIsoLayoutEffect(() => {
    const root = document.documentElement;
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) {
      root.classList.remove("fund-hash-pending");
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const stop = () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };

    const opts = { once: true, passive: true } as const;
    window.addEventListener("wheel", stop, opts);
    window.addEventListener("touchstart", stop, opts);
    window.addEventListener("keydown", stop, { once: true });

    let tries = 0;
    const run = () => {
      if (cancelled) return;
      scrollToId(id, false);
      if (++tries < 6) timers.push(setTimeout(run, 150));
    };
    run();
    root.classList.remove("fund-hash-pending");

    return () => {
      stop();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, []);
  return null;
}
