import type { ReactNode } from "react";
import type { Viewport } from "next";

// The on air screen reaches the edges, so it needs to know where the notch is.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};

export default function LivestreamLayout({ children }: { children: ReactNode }) {
  return children;
}
