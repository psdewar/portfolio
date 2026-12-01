"use client";

import { usePathname } from "next/navigation";
import HostFAQContent from "../components/HostFAQ";

// The confirmation page (/book/[slug]) is a private, single-purpose view, so no FAQ there.
export default function HostFAQ() {
  const pathname = usePathname();
  if (pathname?.startsWith("/book/")) return null;
  return <HostFAQContent />;
}
