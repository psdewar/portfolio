"use client";

import { useEffect, useState } from "react";
import { ACCENT_BG, CONTROL_RADIUS } from "../book/book-tokens";

// Floating bottom-right button: appears once the target is scrolled above the viewport and
// hides while it is on screen.
export default function ScrollToTarget({ targetId, label }: { targetId: string; label: string }) {
  const [onScreen, setOnScreen] = useState(false);
  const [pastTarget, setPastTarget] = useState(false);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setOnScreen(e.isIntersecting);
      if (!e.isIntersecting) setPastTarget(e.boundingClientRect.top < 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [targetId]);

  const show = pastTarget && !onScreen;

  const go = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(targetId)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <div
      aria-hidden={!show}
      className={`pointer-events-none fixed right-0 z-40 flex justify-end px-5 transition-opacity duration-200 ${
        show ? "opacity-100" : "opacity-0"
      }`}
      style={{ bottom: "max(1rem, var(--player-h, 0px), env(safe-area-inset-bottom))" }}
    >
      <button
        onClick={go}
        tabIndex={show ? 0 : -1}
        className={`${show ? "pointer-events-auto" : ""} inline-flex min-h-11 items-center ${CONTROL_RADIUS} ${ACCENT_BG} px-5 py-3 text-sm font-semibold text-white shadow-lg transition-opacity touch-manipulation`}
      >
        {label}
      </button>
    </div>
  );
}
