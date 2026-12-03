"use client";

import PosterClean from "../components/PosterClean";
import { POSTER_TAG } from "../lib/poster-defaults";
import { usePreview } from "./PosterPreview";
import RequestForm from "./RequestForm";

// The poster previews the venue, city, date and doors as the visitor fills them in.
export function PreviewPoster() {
  const { location, date, doorTime, otherDates } = usePreview();
  const nights = date ? [{ date, doorTime: doorTime || undefined }, ...otherDates.filter((o) => o.date).map((o) => ({ date: o.date, doorTime: o.doors || undefined }))] : [];
  return (
    <PosterClean
      invite
      alwaysQr
      venue={(location.venue ?? "").trim()}
      address={location.address ?? undefined}
      date={date || undefined}
      doorTime={doorTime || undefined}
      nights={nights.length >= 2 ? nights : undefined}
      city={location.city ?? ""}
      region={location.region ?? ""}
      tags={POSTER_TAG}
    />
  );
}

export function BookForm({ slug, sig }: { slug: string; sig: string }) {
  return (
    <div id="confirm-form" className="-mx-5 scroll-mt-6 bg-neutral-100 p-5 sm:mx-0 sm:p-6 dark:bg-ftgu-blue-surface">
      <RequestForm slug={slug} sig={sig} />
    </div>
  );
}
