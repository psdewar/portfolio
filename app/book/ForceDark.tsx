"use client";

import { useLayoutEffect } from "react";

const NAVY = "#0F1E33";

// Locks /book and /book/[slug] to dark regardless of the device setting, without changing the site's dark-mode strategy.
// First paint: HostShell carries data-scheme="dark" (the site's dark variant matches descendants of it) and globals.css
// sets the navy and color-scheme on <html> via :has(.book-root). After hydration this sets html[data-scheme="dark"] so the
// shared navbar/footer outside the wrapper follow, rewrites theme-color to navy, and restores both on leaving the book routes.
export default function ForceDark() {
  useLayoutEffect(() => {
    const h = document.documentElement;
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const prev = { s: h.dataset.scheme, c: h.style.colorScheme, m: metas.map((e) => e.content) };
    h.dataset.scheme = "dark";
    h.style.colorScheme = "dark";
    metas.forEach((e) => (e.content = NAVY));
    return () => {
      if (prev.s === undefined) delete h.dataset.scheme;
      else h.dataset.scheme = prev.s;
      h.style.colorScheme = prev.c;
      metas.forEach((e, i) => (e.content = prev.m[i] ?? e.content));
    };
  }, []);
  return null;
}
