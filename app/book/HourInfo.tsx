"use client";

import { useEffect, useRef, useState } from "react";
import { InfoIcon } from "@phosphor-icons/react";

// Toggle popover for what the hour includes; opens on tap, click or keyboard focus.
export default function HourInfo() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref}>
      <button
        type="button"
        aria-label="What the hour includes"
        aria-expanded={open}
        aria-controls="hour-info"
        onClick={() => setOpen((o) => !o)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setOpen(true)}
        className="inline-flex size-11 items-center justify-center rounded-full text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
      >
        <InfoIcon size={24} />
      </button>
      {open && (
        <p
          id="hour-info"
          role="status"
          className="absolute left-0 top-full z-10 mt-1 w-[min(300px,calc(100vw-2.5rem))] rounded-lg bg-neutral-900 p-3 text-left text-sm text-white shadow-lg dark:bg-neutral-100 dark:text-neutral-900"
        >
          The concert itself is an hour. I set up in under 30 minutes, then stay after to meet everyone and clean up. Plan on about 2.5 hours start to finish.
        </p>
      )}
    </div>
  );
}
