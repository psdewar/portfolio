import type { ReactNode } from "react";
import { POSTER_DIMS } from "../lib/poster-formats";

const { W, H } = POSTER_DIMS.pdf;

// Leads the page on phones; sits above Tour stops in the right column on desktop.
export default function PosterPanel({ children }: { children: ReactNode }) {
  return (
    <div className="split:min-w-0">
      <div
        className="relative w-full max-w-[360px] split:max-w-[calc((100dvh-3rem)*0.7727)]"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        {children}
      </div>
    </div>
  );
}
