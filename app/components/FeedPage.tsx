"use client";

import LiveBanner from "./LiveBanner";
import ClipFeed from "./ClipFeed";
import { SupportPill } from "./SupportPill";
import { useOgMode } from "../lib/useOgMode";
import { useScrollLock } from "../hooks/useScrollLock";

// The full-screen clip feed of / and /watch. The only difference is that home opens on the photo.
export default function FeedPage({ withPhoto = false }: { withPhoto?: boolean }) {
  const isOg = useOgMode();
  useScrollLock();

  return (
    <div
      className={`${isOg ? "h-[100dvh] og-mode w-full" : "fixed inset-0"} bg-[#0b0e14]`}
    >
      <LiveBanner />
      <ClipFeed withPhoto={withPhoto} top={<SupportPill variant="hero" />} choices />
    </div>
  );
}
