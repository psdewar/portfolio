"use client";

import { useRef, useState } from "react";
import { ACCENT_OUTLINE } from "../book/book-tokens";
import { storyFullText, type StoryParagraph } from "../data/story";
import { StoryModal } from "./ReadMyStory";

const LINK_STYLE =
  "font-semibold text-neutral-900 underline decoration-neutral-400 underline-offset-4 dark:text-white dark:decoration-neutral-600";

// Whole-paragraph trigger: the lead text and the label open the modal together.
export function StoryLink({ paragraphs, label, lead, className }: { paragraphs: StoryParagraph[]; label: string; lead: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`group block w-full cursor-pointer text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 ${ACCENT_OUTLINE} ${className ?? ""}`}
      >
        {lead}{" "}
        <span className={`group-hover:decoration-current ${LINK_STYLE}`}>{label}</span>
      </button>
      <StoryModal open={open} onClose={close} paragraphs={paragraphs} />
    </>
  );
}

export function StoryButton({ paragraphs, label, className }: { paragraphs: StoryParagraph[]; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button ref={buttonRef} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      <StoryModal open={open} onClose={close} paragraphs={paragraphs} />
    </>
  );
}

export default function StoryReadMore({ paragraphs }: { paragraphs: StoryParagraph[] }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  if (paragraphs.length <= 1) {
    return paragraphs[0] ? <p>{storyFullText(paragraphs[0])}</p> : null;
  }

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="group block w-full text-left"
      >
        {storyFullText(paragraphs[0])}{" "}
        <span className={`group-hover:decoration-current ${LINK_STYLE}`}>
          Read more
        </span>
      </button>
      <StoryModal open={open} onClose={close} paragraphs={paragraphs} />
    </>
  );
}
