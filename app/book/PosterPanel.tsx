import type { ReactNode } from "react";
import { POSTER_DIMS } from "../lib/poster-formats";

const { W, H } = POSTER_DIMS.pdf;

// Pinned beside the scrolling column on desktop; leads the page on phones, left-aligned.
export default function PosterPanel({ children }: { children: ReactNode }) {
  return (
    <div className="split:sticky split:top-6 split:h-[calc(100dvh-3rem)] split:min-w-0 split:flex-1 split:self-start">
      <div
        className="relative w-full max-w-[360px] split:max-w-[calc((100dvh-3rem)*0.7727)]"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        {children}
      </div>
    </div>
  );
}
