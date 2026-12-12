"use client";

import LiveBanner from "./components/LiveBanner";
import ClipFeed from "./components/ClipFeed";
import { BOOK_CTA } from "./book/book-tokens";
import { SupportPill } from "./components/SupportPill";
import { useOgMode } from "./lib/useOgMode";
import { useScrollLock } from "./hooks/useScrollLock";

const HOME_END = { label: BOOK_CTA, href: "/book" };

export default function Page() {
  const isOg = useOgMode();
  useScrollLock();

  return (
    <div
      className={`${isOg ? "h-[100dvh] og-mode w-full" : "fixed inset-0"} bg-[#0b0e14]`}
    >
      <LiveBanner />
      <ClipFeed withPhoto top={<SupportPill variant="hero" />} end={HOME_END} />
    </div>
  );
}
