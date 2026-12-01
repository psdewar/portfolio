import type { PosterCleanProps } from "../components/PosterClean";
import { collapseLines, getPosterLocationText } from "./shows-shared";

export type CleanPamphletShow = {
  date: string;
  city: string;
  region: string;
  venue?: string | null;
  venueLabel?: string | null;
  address?: string | null;
  hideHost?: boolean | null;
  doorTime?: string | null;
  doorLabel?: string | null;
  doorsOpen?: string | null;
};

export type CleanShowsProps = Pick<
  PosterCleanProps,
  | "date"
  | "city"
  | "region"
  | "venue"
  | "posterLine"
  | "address"
  | "hideHost"
  | "doorTime"
  | "doorLabel"
  | "nights"
  | "shows"
>;

const venueOverride = (s: CleanPamphletShow): string => {
  if (s.hideHost) return "";
  const label = s.venueLabel ? collapseLines(s.venueLabel).trim() : "";
  return label && label !== getPosterLocationText(s) ? label : "";
};

const venueKey = (s: CleanPamphletShow): string =>
  venueOverride(s) ||
  [s.hideHost ? "" : s.venue, s.city, s.region]
    .map((p) => (p ?? "").trim().toLowerCase())
    .join("|");

const doorsOf = (s: CleanPamphletShow, fallback: string) => {
  if (s.doorsOpen === "") return {};
  return {
    doorTime: s.doorTime || undefined,
    doorLabel: s.doorsOpen?.trim() || s.doorLabel || fallback || undefined,
  };
};

export function cleanShowsProps(
  shows: CleanPamphletShow[],
  doorsOpenOverride = "",
): CleanShowsProps {
  const sorted = [...shows].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  if (!first) return {};
  if (
    sorted.length > 1 &&
    !sorted.every((s) => venueKey(s) === venueKey(first))
  ) {
    const stops = new Map<string, CleanPamphletShow[]>();
    for (const s of sorted)
      stops.set(venueKey(s), [...(stops.get(venueKey(s)) ?? []), s]);
    return {
      shows: [...stops.values()].map(([head, ...rest]) => ({
        date: head.date,
        ...(rest.length
          ? { dates: [head.date, ...rest.map((s) => s.date)] }
          : {}),
        venue: head.hideHost
          ? ""
          : venueOverride(head) || head.venue?.trim() || "",
        city: head.city,
        region: head.region,
      })),
    };
  }
  return {
    date: first.date,
    city: first.city,
    region: first.region,
    venue: first.hideHost ? undefined : (first.venue ?? undefined),
    posterLine: venueOverride(first) || undefined,
    address: first.hideHost ? undefined : (first.address ?? undefined),
    ...(first.hideHost ? { hideHost: true } : {}),
    ...doorsOf(first, doorsOpenOverride),
    ...(sorted.length > 1
      ? {
          nights: sorted.map((s) => ({
            date: s.date,
            ...doorsOf(s, doorsOpenOverride),
          })),
        }
      : {}),
  };
}
