import type { ReactNode } from "react";
import { posterAspect } from "../lib/poster-formats";

// The only two-column part of the page: the poster (which sizes itself from its own width)
// beside the form that fills it in. The form side must carry id="confirm-form".
export default function PosterFormPair({ poster, form }: { poster: ReactNode; form: ReactNode }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-12">
      <div className="mx-auto w-full max-w-[280px] lg:sticky lg:top-6 lg:max-w-none">
        <div className="relative w-full" style={{ aspectRatio: posterAspect() }}>
          {poster}
        </div>
      </div>
      {form}
    </div>
  );
}
