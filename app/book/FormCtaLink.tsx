"use client";

import type { ReactNode } from "react";
import { focusFormAndScroll } from "../components/ScrollToTarget";

export default function FormCtaLink({ targetId, className, children }: { targetId: string; className: string; children: ReactNode }) {
  return (
    <a
      href={`#${targetId}`}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        focusFormAndScroll(targetId);
      }}
    >
      {children}
    </a>
  );
}
