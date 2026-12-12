"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const SUPPORT_PRESS_MS = 200;

export const HERO_TYPE = "hero-type";

const VARIANTS = {
  hero: {
    root: `w-fit max-w-full hero-pill font-medium leading-tight ${HERO_TYPE}`,
    wedge: "hero-pill-wedge",
    canada: "object-center",
    label: "px-[0.5em]",
    bg: "bg-neutral-900/90 group-hover:bg-neutral-800/90 group-active:bg-neutral-800/90",
    bgPressed: "bg-neutral-800/90",
  },
  chat: {
    root: "w-fit shrink-0 h-11",
    wedge: "w-5",
    canada: "object-center",
    label: "px-2 text-base",
    bg: "bg-neutral-900/80 group-hover:bg-neutral-900 group-active:bg-neutral-900",
    bgPressed: "bg-neutral-900",
  },
  overlay: {
    root: "w-fit shrink-0 h-11",
    wedge: "w-5",
    canada: "object-center",
    label: "px-2 text-base",
    bg: "bg-white/10 group-hover:bg-white/20 group-active:bg-white/20",
    bgPressed: "bg-white/20",
  },
} as const;

const SUPPORT_HREF = "/support";

export function SupportPill({
  variant = "chat",
  onClick,
}: {
  variant?: keyof typeof VARIANTS;
  onClick?: () => void;
}) {
  const router = useRouter();
  const [pressed, setPressed] = useState(false);
  const busy = useRef(false);
  const v = VARIANTS[variant];

  const press = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const go = () => {
      if (onClick) {
        onClick();
        busy.current = false;
        setPressed(false);
      } else {
        router.push(SUPPORT_HREF);
      }
    };
    setPressed(true);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      go();
      return;
    }
    window.setTimeout(go, SUPPORT_PRESS_MS);
  };

  const flag = `support-cta-flag h-full object-cover transition-[filter,opacity] duration-200 w-full ${
    pressed
      ? "grayscale-0 opacity-100"
      : "grayscale opacity-80 group-hover:grayscale-0 group-hover:opacity-100 group-active:grayscale-0 group-active:opacity-100"
  }`;

  const content = (
    <>
      <span className={`${v.wedge} shrink-0 overflow-hidden rounded-l-full`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://upload.wikimedia.org/wikipedia/commons/c/cf/Flag_of_Canada.svg"
          alt=""
          aria-hidden
          width={48}
          height={48}
          className={`${flag} ${v.canada}`}
        />
      </span>
      <span
        className={`support-cta-bg flex flex-1 items-center justify-center whitespace-nowrap pt-0.5 text-center font-bebas uppercase leading-none tracking-wide text-white backdrop-blur-sm transition-colors duration-200 ${v.label} ${
          pressed ? v.bgPressed : v.bg
        }`}
      >
        Support my tour
      </span>
      <span className={`${v.wedge} shrink-0 overflow-hidden rounded-r-full`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://upload.wikimedia.org/wikipedia/en/a/a4/Flag_of_the_United_States.svg"
          alt=""
          aria-hidden
          width={48}
          height={48}
          className={`${flag} object-left`}
        />
      </span>
    </>
  );

  const cls = `group flex items-stretch rounded-full text-white outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${v.root}`;

  if (onClick) {
    return (
      <button type="button" onClick={press} className={cls}>
        {content}
      </button>
    );
  }
  return (
    <Link href={SUPPORT_HREF} onClick={press} className={cls}>
      {content}
    </Link>
  );
}
