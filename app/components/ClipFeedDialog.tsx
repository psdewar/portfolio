"use client";

import { useEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import ClipFeed, { type ClipFeedHandle, type FeedClip } from "./ClipFeed";
import type { FeedEndSpec } from "./feedEnds";
import { focusFormAndScroll } from "./ScrollToTarget";
import { useScrollLock } from "../hooks/useScrollLock";

export default function ClipFeedDialog({
  clips,
  startIndex,
  startTime,
  feedRef,
  trigger,
  onLoud,
  end,
  onClose,
}: {
  clips?: FeedClip[];
  startIndex: number;
  startTime: number;
  feedRef?: RefObject<ClipFeedHandle>;
  trigger?: HTMLElement | null;
  onLoud?: (on: boolean) => void;
  end?: FeedEndSpec;
  onClose: () => void;
}) {
  useScrollLock();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const props = ["visibility", "opacity", "pointerEvents"] as const;
    const hidden = [...document.body.children].filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        el !== dialog &&
        !["SCRIPT", "STYLE"].includes(el.tagName),
    );
    const saved = hidden.map((el) => props.map((k) => el.style[k]));
    hidden.forEach((el) => {
      el.style.visibility = "hidden";
      el.style.opacity = "0";
      el.style.pointerEvents = "none";
    });
    return () =>
      hidden.forEach((el, i) =>
        props.forEach((k, j) => {
          el.style[k] = saved[i][j];
        }),
      );
  }, []);
  useEffect(() => () => trigger?.focus({ preventScroll: true }), [trigger]);
  const feedEnd = end && {
    label: end.label,
    target: end.form ? "form" : end.targetId,
    onSelect: () => {
      onClose();
      window.setTimeout(() => {
        if (end.targetId) {
          if (end.form) focusFormAndScroll(end.targetId);
          else document.getElementById(end.targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        end.onSelect?.();
      }, 80);
    },
  };
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Clip viewer"
      className="fixed inset-0 isolate z-[2000] bg-black"
    >
      <ClipFeed
        ref={feedRef}
        clips={clips}
        withPhoto={false}
        startIndex={startIndex}
        startTime={startTime}
        initialSound
        end={feedEnd}
        onClose={onClose}
        onLoudPlay={onLoud && (() => onLoud(true))}
        onLoudEnd={onLoud && (() => onLoud(false))}
      />
    </div>,
    document.body,
  );
}
