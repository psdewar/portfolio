"use client";

import PosterClean from "../components/PosterClean";
import { PAY_WHAT_YOU_CAN_TAG } from "../lib/poster-defaults";
import { usePreview } from "./PosterPreview";
import RequestForm from "./RequestForm";

// The poster previews the venue, city, date and doors as the visitor fills them in.
export function PreviewPoster() {
  const { organization, location, date, doorTime } = usePreview();
  return (
    <PosterClean
      invite
      showQr
      venue={(location.venue ?? "").trim() || organization.trim()}
      address={location.address ?? undefined}
      date={date || undefined}
      doorTime={doorTime || undefined}
      city={location.city ?? ""}
      region={location.region ?? ""}
      tags={PAY_WHAT_YOU_CAN_TAG}
    />
  );
}

const CHECKLIST_LIMIT = 4;

export function BookForm() {
  return (
    <div id="confirm-form" className="scroll-mt-6 bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900">
      <RequestForm itemLimit={CHECKLIST_LIMIT} />
    </div>
  );
}
