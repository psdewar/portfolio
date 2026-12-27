import { useState } from "react";
import type { SocialKind } from "../../lib/social-destinations";
import { dangerButtonClass, helperClass, secondaryButtonClass } from "./ui";

/** Asks twice, and the second button is never where the first was, so a double tap ends nothing. */
export default function EndLive({
  kind,
  ending,
  onEnd,
}: {
  kind: SocialKind;
  ending: boolean;
  onEnd: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const name = kind === "public" ? "End live" : "End rehearsal";

  // A fragment: the button sits in the page's button row, and the question takes a line under it.
  return (
    <>
      <button
        type="button"
        disabled={ending}
        aria-expanded={asking && !ending}
        onClick={() => setAsking(true)}
        className={dangerButtonClass}
      >
        {ending ? "Ending…" : name}
      </button>
      {asking && !ending && (
        <div role="group" aria-label={name} className="order-1 basis-full">
          <div className="flex flex-wrap gap-3">
            <button type="button" autoFocus onClick={() => setAsking(false)} className={secondaryButtonClass}>
              Keep going
            </button>
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                onEnd();
              }}
              className={`${dangerButtonClass} !border-red-600 !bg-red-600 !text-white hover:!bg-red-700`}
            >
              {name} now
            </button>
          </div>
          <p className={`mt-2 ${helperClass}`}>
            {kind === "public" ? "It stops everywhere and stays ended." : "It stops and stays ended."}
          </p>
        </div>
      )}
    </>
  );
}
