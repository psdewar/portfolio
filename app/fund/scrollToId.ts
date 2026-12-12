export function scrollToId(id: string, smooth: boolean) {
  const el = document.getElementById(id);
  if (!el) return false;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: smooth && !reduced ? "smooth" : "instant", block: "start" });
  return true;
}

export function jumpToHash(id: string) {
  if (!scrollToId(id, true)) return;
  history.replaceState(null, "", `#${id}`);
}
