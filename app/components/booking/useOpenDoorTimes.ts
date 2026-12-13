"use client";

import { useEffect, useRef, useState } from "react";
import { isRealIsoDate } from "../../lib/dates";

export type DayAvailability = { open: string[]; blockers: number };
type Place = { venue: string; address: string; city: string; region: string; country: string };

const NUMBER_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

export const dayFullHint = (blockers: number) =>
  `I'm booked for ${blockers === 1 ? "a show" : `${NUMBER_WORDS[blockers] ?? blockers} shows`} that day. Pick another day.`;

export function useOpenDoorTimes({
  slug,
  sig,
  dates,
  place,
}: {
  slug: string;
  sig: string;
  dates: string[];
  place?: Place;
}) {
  const [byDate, setByDate] = useState<Record<string, DayAvailability>>({});
  const { venue = "", address = "", city = "", region = "", country = "" } = place ?? {};
  const withPlace = !!place && !!city && !!region;
  const requested = useRef(new Set<string>());
  const done = useRef(new Set<string>());
  const lastPlace = useRef("");
  const datesKey = [...new Set(dates.filter(isRealIsoDate))].join(",");

  useEffect(() => {
    if (!datesKey) return;
    const controller = new AbortController();
    const started: string[] = [];
    const placeKey = withPlace ? [venue, address, city, region, country].join("|") : "";
    if (lastPlace.current !== placeKey) {
      lastPlace.current = placeKey;
      requested.current.clear();
      done.current.clear();
    }
    datesKey.split(",").forEach((date) => {
      const key = date;
      if (requested.current.has(key)) return;
      requested.current.add(key);
      started.push(key);
      const params = new URLSearchParams({ slug, sig, date });
      if (withPlace) Object.entries({ venue, address, city, region, country }).forEach(([k, v]) => params.set(k, v));
      fetch(`/api/confirm?${params}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          done.current.add(key);
          setByDate((prev) => ({ ...prev, [date]: { open: data.open, blockers: data.blockers } }));
        })
        .catch(() => {});
    });
    return () => {
      controller.abort();
      started.forEach((key) => {
        if (!done.current.has(key)) requested.current.delete(key);
      });
    };
  }, [slug, sig, datesKey, withPlace, venue, address, city, region, country]);

  return byDate;
}
