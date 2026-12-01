"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { HONORARIUM_DEFINITION } from "../lib/sponsor";
import { CONTROL_RADIUS } from "./book-tokens";

const TIP = HONORARIUM_DEFINITION;
const GAP = 10;
const MARGIN = 12;

export default function HonorariumTip() {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const mouse = useRef(false);
  const kbd = useRef(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ below: false, shift: 0, anchor: 0 });

  useLayoutEffect(() => {
    if (!open || !bubble.current || !root.current) return;
    const w = bubble.current.offsetWidth;
    const r = root.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const fitsRight = r.right + GAP + w <= vw - MARGIN;
    const shift = Math.min(0, vw - MARGIN - (r.left + w));
    setPos(fitsRight ? { below: false, shift: 0, anchor: 0 } : { below: true, shift, anchor: r.width / 2 });
  }, [open]);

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
        style={
          pos.below
            ? { top: `calc(100% + ${GAP}px)`, left: pos.shift }
            : { left: `calc(100% + ${GAP}px)`, top: "50%", transform: "translateY(-50%)" }
        }
        className={`pointer-events-none absolute z-20 w-max whitespace-nowrap bg-neutral-900 px-3 py-2 text-left text-sm leading-snug text-white ${CONTROL_RADIUS} ${open ? "" : "hidden"}`}
      >
        {TIP}
        <span
          aria-hidden
          style={pos.below ? { left: pos.anchor - pos.shift - 5 } : undefined}
          className={`absolute h-0 w-0 border-[5px] border-transparent ${
            pos.below ? "bottom-full border-b-neutral-900" : "right-full top-1/2 -translate-y-1/2 border-r-neutral-900"
          }`}
        />
      </span>
    </span>
  );
}
