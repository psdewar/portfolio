"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSTER_DIMS } from "../lib/poster-formats";

const { W, H } = POSTER_DIMS.pdf;

// Desktop only; the narrow layout uses MobilePoster.
export default function PosterPanel({ children }: { children: ReactNode }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px) and (min-height: 500px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return (
    <div className="hidden split:block split:min-w-0">
      <div
        className="relative w-full sm:max-w-[360px] split:max-w-[calc((100dvh-3rem)*0.7727)]"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        {wide && children}
      </div>
    </div>
  );
}

// Below the split breakpoint: mounts when scrolled near, so the photo is not requested up front. The box reserves the poster's ratio.
export function MobilePoster({ children }: { children: ReactNode }) {
  const [near, setNear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative -mx-5 -mt-10 w-[calc(100%+2.5rem)] sm:-mx-10 sm:w-[calc(100%+5rem)]" style={{ aspectRatio: `${W} / ${H}` }}>
      {near && children}
    </div>
  );
}
