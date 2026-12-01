"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import Poster from "../components/Poster";
import { PAY_WHAT_YOU_CAN_TAG } from "../lib/poster-defaults";
import { BRING } from "./IBring";
import RequestForm from "./RequestForm";

type Draft = { organization: string; location: string };
const DraftContext = createContext<{ draft: Draft; setDraft: (d: Draft) => void }>({
  draft: { organization: "", location: "" },
  setDraft: () => {},
});

function splitLocation(raw: string) {
  const i = raw.lastIndexOf(",");
  if (i < 0) return { city: raw.trim(), region: "" };
  return { city: raw.slice(0, i).trim(), region: raw.slice(i + 1).trim() };
}

// /book: the poster previews the venue and city as they are typed into the form.
export function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>({ organization: "", location: "" });
  return <DraftContext.Provider value={{ draft, setDraft }}>{children}</DraftContext.Provider>;
}

export function PreviewPoster() {
  const { draft } = useContext(DraftContext);
  const { city, region } = splitLocation(draft.location);
  return (
    <Poster
      preview
      invite
      showQr
      venue={draft.organization.trim() || "Your venue"}
      city={city || (region ? "" : "Your city")}
      region={region}
      tags={PAY_WHAT_YOU_CAN_TAG}
    />
  );
}

export function BookForm() {
  const { setDraft } = useContext(DraftContext);
  return (
    <div
      id="confirm-form"
      className="scroll-mt-6 rounded-lg bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900"
    >
      <RequestForm
        itemLimit={BRING.length}
        onPreview={(organization, location) => setDraft({ organization, location })}
      />
    </div>
  );
}
