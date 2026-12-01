"use client";

import { useEffect, useState } from "react";

// Floating button at the bottom-right: shows once the target has scrolled out of view above,
// and stays hidden while `hideWhileVisible` is on screen so it never covers that content.
export default function ScrollToTarget({
  targetId,
  label,
  hideWhileVisible,
}: {
  targetId: string;
  label: string;
  hideWhileVisible?: string[];
}) {
  const [above, setAbove] = useState(false);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const io = new IntersectionObserver(([entry]) =>
      setAbove(!entry.isIntersecting && entry.boundingClientRect.top < 0),
    );
    io.observe(target);
    return () => io.disconnect();
  }, [targetId]);

  useEffect(() => {
    const io = new IntersectionObserver((entries) =>
      setBlockedIds((prev) => {
        const next = new Set(prev);
        for (const e of entries) {
          if (e.isIntersecting) next.add(e.target.id);
          else next.delete(e.target.id);
        }
        return [...next];
      }),
    );
    for (const id of hideWhileVisible ?? []) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [hideWhileVisible]);

  const show = above && blockedIds.length === 0;

  const go = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(targetId)?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "center",
    });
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
