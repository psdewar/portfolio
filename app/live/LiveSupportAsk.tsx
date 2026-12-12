"use client";

import { useEffect, useRef, type ReactNode } from "react";
import posthog from "posthog-js";
import { PendingRsvpProvider, ShowRow, isRsvpEvent } from "../components/ShowRow";
import type { TimelineEvent } from "../data/timeline";
import { getViewport } from "../Navbar";
import { LIVE_STRIP_ROW_PX } from "./useLiveLayout";

const STRIP_ROW_LG_PX = 72;
const STRIP_ROW_MAX_PX = 120;

export interface LiveSupportAskCore {
  upcomingShows: TimelineEvent[];
  onOpenSupport: () => void;
  place?: string | null;
}

const MOBILE_SHEET_HEADING_FONT = "clamp(1.75rem, 7vw, 2.25rem)";

export function LiveSupportAsk({
  upcomingShows,
  place,
  tone = "auto",
  variant = "sheet",
  stripColumns = 2,
  stripRowPx = null,
  children,
}: LiveSupportAskCore & {
  tone?: "auto" | "dark";
  variant?: "sheet" | "strip" | "side";
  stripColumns?: number;
  stripRowPx?: number | null;
  children?: ReactNode;
}) {
  const cityHeadingClass = "font-semibold leading-[0.95]";
  const mobileHeadingSize = { fontSize: MOBILE_SHEET_HEADING_FONT };
  const headingText = place ? `Pull up in ${place}` : null;
  const picked = new Set(
    [...upcomingShows.filter(isRsvpEvent), ...upcomingShows.filter((event) => !isRsvpEvent(event))].slice(0, 4),
  );
  const firstFour = upcomingShows.filter((event) => picked.has(event));
  const headingToneClass = tone === "dark" ? "text-white" : "text-neutral-900 dark:text-white";
  const showCount = variant === "sheet" ? upcomingShows.length : firstFour.length;
  const shownCaptured = useRef(false);
  useEffect(() => {
    if (showCount === 0 || shownCaptured.current) return;
    shownCaptured.current = true;
    posthog.capture("live_support_ask_shown", { variant, show_count: showCount });
  }, [showCount, variant]);

  const trackShowTap = (event: TimelineEvent, position: number) => {
    if (!isRsvpEvent(event)) return;
    posthog.capture("live_show_row_tap", {
      variant,
      position,
      slug: event.url?.split("/").filter(Boolean).pop(),
    });
  };

  const surfaceToneClass = tone === "dark" ? "bg-black" : "bg-neutral-50 dark:bg-page";

  const sideHeading = variant === "side";
  const scheduleHeadingRow = (
    <div
      className={`flex shrink-0 gap-4 px-4 ${
        sideHeading ? "mt-4 mb-3 items-baseline" : "mt-3 mb-1 h-10 items-baseline"
      }`}
    >
      {headingText && (
        <h3
          className={`min-w-0 -mb-[0.2em] pb-[0.2em] ${cityHeadingClass} ${headingToneClass} truncate whitespace-nowrap`}
          style={{ fontSize: sideHeading ? "2.5rem" : "2rem" }}
        >
          {headingText}
        </h3>
      )}
    </div>
  );

  if (variant === "side") {
    if (!headingText && firstFour.length === 0) return null;
    return (
      <PendingRsvpProvider>
        <div className={`flex flex-col ${surfaceToneClass}`}>
          {scheduleHeadingRow}
          {firstFour.length > 0 && (
            <div className="flex shrink-0 flex-col px-4">
              {firstFour.map((event, i) => (
                <div key={event.id} className="contents" onClick={() => trackShowTap(event, i)}>
                  <ShowRow event={event} tone={tone} quietRsvp size="lg" />
                </div>
              ))}
            </div>
          )}
        </div>
      </PendingRsvpProvider>
    );
  }

  if (variant === "strip") {
    const stretch = stripRowPx != null && stripRowPx >= LIVE_STRIP_ROW_PX;
    const rowPx = stretch ? Math.min(stripRowPx, STRIP_ROW_MAX_PX) : null;
    const stripSize = stretch && stripRowPx >= STRIP_ROW_LG_PX ? "lg" : "md";
    return (
      <PendingRsvpProvider>
        <div className={`scrollbar-hide flex h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden ${surfaceToneClass}`}>
          {scheduleHeadingRow}
          {firstFour.length > 0 && (
            <div
              className={`grid shrink-0 gap-x-4 px-4 ${stripColumns === 4 ? "grid-cols-4" : "grid-cols-2"}`}
              style={rowPx != null ? { gridAutoRows: `${rowPx}px` } : undefined}
            >
              {firstFour.map((event, i) => (
                <div key={event.id} className="contents" onClick={() => trackShowTap(event, i)}>
                  <ShowRow event={event} tone={tone} quietRsvp size={stripSize} />
                </div>
              ))}
            </div>
          )}
        </div>
      </PendingRsvpProvider>
    );
  }

  return (
    <PendingRsvpProvider>
      <div className={`relative ${surfaceToneClass}`}>
        {place && (
          <h3
            className={`pt-3 pb-2 px-4 w-fit ${cityHeadingClass} ${headingToneClass}`}
            style={mobileHeadingSize}
          >
            Pull up in {place}
          </h3>
        )}
        <div className="px-4 flex flex-col">
          {upcomingShows.map((event, i) => (
            <div key={event.id} className="contents" onClick={() => trackShowTap(event, i)}>
              <ShowRow event={event} tone={tone} quietRsvp />
            </div>
          ))}
        </div>
        {children}
      </div>
    </PendingRsvpProvider>
  );
}
