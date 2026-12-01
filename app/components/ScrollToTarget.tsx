"use client";

import { useEffect, useState } from "react";

// Floating button at the bottom-right that appears once the target has scrolled out of view.
const PILL = "bg-blue-600 hover:bg-blue-700 text-white";

export default function ScrollToTarget({
  targetId,
  label,
  direction,
}: {
  targetId: string;
  label: string;
  direction: "up" | "down";
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const io = new IntersectionObserver(([entry]) =>
      setShow(
        !entry.isIntersecting &&
          (direction === "up" ? entry.boundingClientRect.top < 0 : entry.boundingClientRect.top > 0),
      ),
    );
    io.observe(target);
    return () => io.disconnect();
  }, [targetId, direction]);

  const go = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(targetId)?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: direction === "up" ? "center" : "start",
    });
  };

  return (
    <>
      <div
        aria-hidden={!show}
        className={`pointer-events-none fixed right-0 z-40 flex justify-end px-4 transition-opacity duration-200 ${
          show ? "opacity-100" : "opacity-0"
        }`}
        style={{ bottom: "max(1rem, var(--player-h, 0px), env(safe-area-inset-bottom))" }}
      >
        <button
          onClick={go}
          tabIndex={show ? 0 : -1}
          className={`${show ? "pointer-events-auto" : ""} inline-flex min-h-11 items-center rounded-full ${PILL} font-semibold text-sm px-5 py-3 shadow-lg hover:opacity-90 transition-opacity touch-manipulation`}
        >
          {label}
        </button>
      </div>
    </>
  );
}
