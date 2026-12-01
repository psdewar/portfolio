"use client";

import type { ReactNode } from "react";
import { focusFormAndScroll } from "../components/ScrollToTarget";

export default function FormCtaLink({ targetId, id, className, children }: { targetId: string; id?: string; className: string; children: ReactNode }) {
  return (
    <a
      id={id}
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
