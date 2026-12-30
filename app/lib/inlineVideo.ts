// Some in-app web views (X on iPhone) turn inline playback off: iOS then ignores playsInline and any
// play(), muted ones too, takes over the screen with its own full screen player. Where this is false:
// never play without a tap, keep a single element playing, and keep posters in place of decoration.
// Found by ability, never by app name. Browsers without WebKit's presentation modes play inline.

export type NativePlayerVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitDisplayingFullscreen?: boolean;
  webkitExitFullscreen?: () => void;
};

let inline: boolean | undefined;

export function canPlayInline(): boolean {
  if (typeof window === "undefined") return true;
  if (inline === undefined) {
    const probe = document.createElement("video") as NativePlayerVideo;
    // The media query decides on iPhone: before metadata the mode check says "no" in both settings.
    // The mode check only spares browsers that do not know the query.
    inline =
      window.matchMedia("(-webkit-video-playable-inline)").matches ||
      probe.webkitSupportsPresentationMode?.("inline") !== false;
  }
  return inline;
}
