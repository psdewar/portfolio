"use client";

import { useEffect, useState } from "react";

// Floating bottom-right button: appears once the first target is scrolled past and no target
// is on screen; jumps to the nearest one.
export default function ScrollToTarget({ targetIds, label }: { targetIds: string[]; label: string }) {
  const [visible, setVisible] = useState<string[]>([]);
  const [pastFirst, setPastFirst] = useState(false);
  const key = targetIds.join("|");

  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      setVisible((prev) => {
        const next = new Set(prev);
        for (const e of entries) {
          if (e.isIntersecting) next.add(e.target.id);
          else next.delete(e.target.id);
          if (!e.isIntersecting && e.target.id === targetIds[0]) setPastFirst(e.boundingClientRect.top < 0);
        }
        return [...next];
      });
    });
    for (const id of key.split("|")) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const show = pastFirst && visible.length === 0;

  const go = () => {
    const mid = window.innerHeight / 2;
    let best: HTMLElement | null = null;
    let bestDist = Infinity;
    for (const id of targetIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const dist = Math.abs((r.top + r.bottom) / 2 - mid);
      if (dist < bestDist) {
        best = el;
        bestDist = dist;
      }
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    best?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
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
        className={`${show ? "pointer-events-auto" : ""} inline-flex min-h-11 items-center rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg transition-opacity hover:bg-blue-700 touch-manipulation`}
      >
        {label}
      </button>
    </div>
  );
}
