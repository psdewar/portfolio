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

// Floating booking button: full width between the side gutters on phones, bottom-right pill from lg up.
// Hides while the target is on screen. Without hideWhileId it appears once the target has scrolled
// above the viewport. With hideWhileId it shows only once that element (the hero CTA) has scrolled above the viewport and the
// target is not on screen; it starts hidden until the first observer callback.
export default function ScrollToTarget({ targetId, label, hideWhileId }: { targetId: string; label: string; hideWhileId?: string }) {
  const [onScreen, setOnScreen] = useState(false);
  const [pastTarget, setPastTarget] = useState(false);
  const [heroOnScreen, setHeroOnScreen] = useState(false);
  const [heroAbove, setHeroAbove] = useState(false);
  const [observed, setObserved] = useState(false);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const hero = hideWhileId ? document.getElementById(hideWhileId) : null;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === hero) {
          setHeroOnScreen(e.isIntersecting);
          if (!e.isIntersecting) setHeroAbove(e.boundingClientRect.top < 0);
        } else {
          setOnScreen(e.isIntersecting);
          if (!e.isIntersecting) setPastTarget(e.boundingClientRect.top < 0);
        }
      }
      setObserved(true);
    });
    io.observe(el);
    if (hero) io.observe(hero);
    return () => io.disconnect();
  }, [targetId, hideWhileId]);

  const show = hideWhileId ? observed && !onScreen && !heroOnScreen && heroAbove : !onScreen && pastTarget;

  return (
    <div
      aria-hidden={!show}
      className={`pointer-events-none fixed left-5 right-5 z-40 flex justify-end transition-opacity duration-200 lg:left-auto lg:right-0 lg:px-5 ${
        show ? "opacity-100" : "opacity-0"
      }`}
      style={{ bottom: "max(1rem, var(--player-h, 0px), env(safe-area-inset-bottom))" }}
    >
      <button
        onClick={() => focusFormAndScroll(targetId)}
        tabIndex={show ? 0 : -1}
        className={`${show ? "pointer-events-auto" : ""} inline-flex min-h-11 w-full items-center justify-center text-center lg:w-auto ${CONTROL_RADIUS} ${ACCENT_BG} px-5 shadow-lg transition-opacity touch-manipulation`}
      >
        {label}
      </button>
    </div>
  );
}
