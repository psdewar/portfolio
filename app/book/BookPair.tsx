"use client";

import Poster from "../components/Poster";
import { PAY_WHAT_YOU_CAN_TAG } from "../lib/poster-defaults";
import { usePreview } from "./PosterPreview";
import RequestForm from "./RequestForm";

// The poster previews the venue, city, date and doors as the visitor fills them in.
export function PreviewPoster() {
  const { organization, location, date, doorTime } = usePreview();
  const city = (location.city ?? "").trim();
  const region = (location.region ?? "").trim();
  return (
    <Poster
      preview
      invite
      showQr
      venue={(location.venue ?? "").trim() || organization.trim() || "Your venue"}
      address={location.address}
      date={date || undefined}
      doorTime={doorTime || undefined}
      city={city || (region ? "" : "Your city")}
      region={region}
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
