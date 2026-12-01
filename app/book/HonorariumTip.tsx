"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { CONTROL_RADIUS } from "./book-tokens";

const TIP = "Recognizes the concert itself, separate from expenses.";

export default function HonorariumTip() {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const mouse = useRef(false);
  const kbd = useRef(false);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!open || !bubble.current) return;
    const b = bubble.current.getBoundingClientRect();
    const margin = 12;
    const edge = root.current?.closest("form")?.getBoundingClientRect().right ?? window.innerWidth;
    setShift(Math.min(0, Math.min(edge, window.innerWidth) - margin - (b.right - shift)));
  }, [open, shift]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <span ref={root} className="relative inline-block">
      <span
        tabIndex={0}
        aria-describedby={id}
        onPointerDown={(e) => {
          mouse.current = e.pointerType === "mouse";
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
        onClick={() => setOpen((v) => (mouse.current ? true : !v))}
        onFocus={(e) => {
          kbd.current = e.currentTarget.matches(":focus-visible");
          if (kbd.current) setOpen(true);
        }}
        onBlur={() => kbd.current && setOpen(false)}
        className="relative cursor-help underline decoration-dotted underline-offset-4 after:absolute after:-inset-y-3 after:inset-x-0 after:content-['']"
      >
        honorarium
      </span>
      <span
        ref={bubble}
        id={id}
        role="tooltip"
        style={{ marginLeft: shift }}
        className={`pointer-events-none absolute bottom-full left-0 z-20 mb-2 w-max max-w-[240px] bg-neutral-900 sm:max-w-none sm:whitespace-nowrap px-3 py-2 text-left text-sm leading-snug text-white ${CONTROL_RADIUS} ${open ? "" : "hidden"}`}
      >
        {TIP}
      </span>
    </span>
  );
}
