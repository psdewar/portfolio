"use client";

import { useState } from "react";
import { GlobeIcon } from "@phosphor-icons/react";
import type { Preflight as Result } from "../../lib/preflight";
import type { SocialKind } from "../../lib/social-destinations";
import { helperClass, secondaryButtonClass, sendJson } from "./ui";

/** `marks`: how each channel was set up when it was asked. */
export type Checked = Result & { at: number; marks: Record<string, string> };

const verdict = ({ go, unchecked, text }: Result["website"]) =>
  go ? "Go." : `${unchecked ? "Not checked" : "No go"}. ${text}`;

const STALE_MS = 30 * 60_000;

export const isFresh = (checked: Checked | undefined, now: number): checked is Checked =>
  !!checked && now - checked.at < STALE_MS;

/** The button and what is not a channel's. Each channel's Go or No go shows in its own row. */
export default function Preflight({
  kind,
  checked,
  now,
  onChecked,
}: {
  kind: SocialKind;
  checked: Checked | undefined;
  now: number;
  onChecked: (result: Result) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const check = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await sendJson<Result>(`/api/admin/livestream/check?kind=${kind}`, "GET");
      onChecked(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check");
    }
    setBusy(false);
  };

  const fresh = isFresh(checked, now);
  const under = `order-1 col-span-2 ${helperClass}`;
  const red = "!text-red-700 dark:!text-red-400";
  return (
    <div className="contents" aria-live="polite">
      <button type="button" onClick={check} disabled={busy} className={`${secondaryButtonClass} !px-2 !py-0 leading-tight`}>
        {busy ? "Checking..." : "Check all channels"}
      </button>
      {error && <p className={`${under} ${red}`}>{error}</p>}
      {fresh ? (
        <>
          <p className={`${under} flex items-start gap-1 ${checked.website.go || checked.website.unchecked ? "" : red}`}>
            <GlobeIcon size={16} aria-hidden className="mt-0.5 shrink-0" />
            Website: {verdict(checked.website)}
          </p>
          {checked.sender && (
            <p className={`${under} ${checked.sender.go || checked.sender.unchecked ? "" : red}`}>
              Sender: {verdict(checked.sender)}
            </p>
          )}
          <p className={under}>
            Checked{" "}
            {new Date(checked.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Only a rehearsal
            proves the keys and the picture.
          </p>
        </>
      ) : (
        checked && <p className={under}>The last check is over 30 minutes old.</p>
      )}
    </div>
  );
}
