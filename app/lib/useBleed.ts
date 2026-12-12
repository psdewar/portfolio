import { useEffect, useLayoutEffect, type RefObject } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useBleed(ref: RefObject<HTMLElement>, enabled = true) {
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const measure = () => {
      el.style.setProperty("--gl", "0px");
      el.style.setProperty("--gr", "0px");
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      el.style.setProperty("--cw", `${rect.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}px`);
      el.style.setProperty("--gl", `${Math.max(0, rect.left)}px`);
      el.style.setProperty("--gr", `${Math.max(0, document.documentElement.clientWidth - rect.right)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (el.parentElement) ro.observe(el.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, enabled]);
}
