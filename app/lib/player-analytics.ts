import posthog from "posthog-js";

export type PlayerSurface = "mini" | "overlay" | "lockscreen";
export type PlayerSource = "tap" | "auto" | "lockscreen";

export const viewportClass = () => (window.innerWidth < 640 ? "phone" : window.innerWidth < 1024 ? "tablet" : "desktop");

export const capturePlayer = (event: string, props: Record<string, string | number | boolean>) =>
  posthog.capture(event, { ...props, viewport: viewportClass() });
