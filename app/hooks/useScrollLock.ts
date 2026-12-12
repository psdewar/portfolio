import { useEffect, useSyncExternalStore } from "react";

let locks = 0;
const BODY_KEYS = ["overflow", "position", "top", "left", "right", "width"] as const;
let saved = {
  html: { overflow: "", overscrollBehavior: "" },
  body: {} as Record<(typeof BODY_KEYS)[number], string>,
  y: 0,
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const body = document.body;
    if (locks++ === 0) {
      saved = {
        html: {
          overflow: html.style.overflow,
          overscrollBehavior: html.style.overscrollBehavior,
        },
        body: Object.fromEntries(
          BODY_KEYS.map((k) => [k, body.style[k]]),
        ) as typeof saved.body,
        y: window.scrollY,
      };
      html.style.overflow = "hidden";
      html.style.overscrollBehavior = "none";
      Object.assign(body.style, {
        overflow: "hidden",
        position: "fixed",
        top: `-${saved.y}px`,
        left: "0",
        right: "0",
        width: "100%",
      });
      emit();
    }
    return () => {
      if (--locks === 0) {
        Object.assign(html.style, saved.html);
        Object.assign(body.style, saved.body);
        window.scrollTo({ top: saved.y, left: 0, behavior: "instant" });
        emit();
      }
    };
  }, [active]);
}

export function useScrollLocked() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => locks > 0,
    () => false,
  );
}
