"use client";

import { useState } from "react";
import Poster from "../components/Poster";
import { PAY_WHAT_YOU_CAN_TAG } from "../lib/poster-defaults";
import PosterFormPair from "./PosterFormPair";
import RequestForm from "./RequestForm";

function splitLocation(raw: string) {
  const i = raw.lastIndexOf(",");
  if (i < 0) return { city: raw.trim(), region: "" };
  return { city: raw.slice(0, i).trim(), region: raw.slice(i + 1).trim() };
}

// /book: the poster previews the venue and city as they are typed into the form.
export default function BookPair({ itemLimit }: { itemLimit: number }) {
  const [organization, setOrganization] = useState("");
  const [location, setLocation] = useState("");
  const { city, region } = splitLocation(location);
  return (
    <PosterFormPair
      poster={
        <Poster
          preview
          invite
          showQr
          venue={organization.trim() || "Your venue"}
          city={city || (region ? "" : "Your city")}
          region={region}
          tags={PAY_WHAT_YOU_CAN_TAG}
        />
      }
      form={
        <div
          id="confirm-form"
          className="scroll-mt-6 rounded-lg bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900"
        >
          <RequestForm
            itemLimit={itemLimit}
            onPreview={(o, l) => {
              setOrganization(o);
              setLocation(l);
            }}
          />
        </div>
      }
    />
  );
}
