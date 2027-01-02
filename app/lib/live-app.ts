// The phone app shows the admin page over its camera and listens under this name. A browser has none.
type Handler = { postMessage: (message: unknown) => void };
const handler = () =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { webkit?: { messageHandlers?: { live?: Handler } } }).webkit?.messageHandlers?.live;

export const inLiveApp = () => !!handler();

export function tellApp(type: "ending" | "ended" | "endFailed") {
  try {
    handler()?.postMessage({ type });
  } catch {}
}
