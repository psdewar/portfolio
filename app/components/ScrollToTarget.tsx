"use client";

import { useEffect, useState } from "react";
import { ACCENT_BG, CONTROL_RADIUS } from "../book/book-tokens";

// Focus runs first and synchronously: iOS Safari opens the keyboard only for focus inside the tap itself.
// It lands on the first empty text field, so a visitor mid-form keeps what they typed.
export function focusFormAndScroll(targetId: string) {
  const root = document.getElementById(targetId);
  if (!root) return;
  const fields = root.querySelectorAll<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="checkbox"]):not([tabindex="-1"]):not([disabled])',
  );
  [...fields].find((f) => !f.value)?.focus({ preventScroll: true });
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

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

  return (
    <div
      aria-hidden={!show}
      className={`pointer-events-none fixed right-0 z-40 flex justify-end px-5 transition-opacity duration-200 ${
        show ? "opacity-100" : "opacity-0"
      }`}
      style={{ bottom: "max(1rem, var(--player-h, 0px), env(safe-area-inset-bottom))" }}
    >
      <button
        onClick={() => focusFormAndScroll(targetId)}
        tabIndex={show ? 0 : -1}
        className={`${show ? "pointer-events-auto" : ""} inline-flex min-h-11 items-center ${CONTROL_RADIUS} ${ACCENT_BG} px-5 py-3 text-sm font-semibold text-white shadow-lg transition-opacity touch-manipulation`}
      >
        {label}
      </button>
    </div>
  );
}
