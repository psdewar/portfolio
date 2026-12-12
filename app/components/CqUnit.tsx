"use client";

import { useEffect, useRef } from "react";

export default function CqUnit() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || CSS.supports("width", "1cqw")) return;
    const measure = () => host.style.setProperty("--pu", `${host.getBoundingClientRect().width / 100}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);
  return <span ref={ref} hidden />;
}
