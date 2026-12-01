"use client";

import Poster from "../components/Poster";
import { PAY_WHAT_YOU_CAN_TAG } from "../lib/poster-defaults";
import { useShared } from "./FormStore";
import { BRING } from "./IBring";
import RequestForm from "./RequestForm";

function splitLocation(raw: string) {
  const i = raw.lastIndexOf(",");
  if (i < 0) return { city: raw.trim(), region: "" };
  return { city: raw.slice(0, i).trim(), region: raw.slice(i + 1).trim() };
}

// The poster previews the venue and city as they are typed into either form.
export function PreviewPoster() {
  const [organization] = useShared("organization", "");
  const [location] = useShared("location", "");
  const { city, region } = splitLocation(location);
  return (
    <Poster
      preview
      invite
      showQr
      venue={organization.trim() || "Your venue"}
      city={city || (region ? "" : "Your city")}
      region={region}
      tags={PAY_WHAT_YOU_CAN_TAG}
    />
  );
}

export function BookForm({ id }: { id: string }) {
  return (
    <div id={id} className="scroll-mt-6 rounded-lg bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900">
      <RequestForm itemLimit={BRING.length} />
    </div>
  );
}
