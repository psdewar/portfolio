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

// Floating bottom-right button: hides while the target is on screen. Without hideWhileId it
// appears once the target has scrolled above the viewport. With hideWhileId it also stays
// hidden until that element (the hero CTA) has scrolled off the top, then shows until the target.
export default function ScrollToTarget({ targetId, label, hideWhileId }: { targetId: string; label: string; hideWhileId?: string }) {
  const [onScreen, setOnScreen] = useState(false);
  const [pastTarget, setPastTarget] = useState(false);
  const [heroOnScreen, setHeroOnScreen] = useState(false);
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const hero = hideWhileId ? document.getElementById(hideWhileId) : null;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === hero) {
          setHeroOnScreen(e.isIntersecting);
          if (!e.isIntersecting) setPastHero(e.boundingClientRect.top < 0);
        } else {
          setOnScreen(e.isIntersecting);
          if (!e.isIntersecting) setPastTarget(e.boundingClientRect.top < 0);
        }
      }
    });
    io.observe(el);
    if (hero) io.observe(hero);
    return () => io.disconnect();
  }, [targetId, hideWhileId]);

  const show = !onScreen && (hideWhileId ? pastHero && !heroOnScreen : pastTarget);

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
