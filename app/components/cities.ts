import { showLabel } from "../api/shared/moments";
import { getShows, isTourConcert } from "../lib/shows";

const YEAR_START = "2026-01-01";
const YEAR_CUTOFF = "2026-11-30";

export const STATED_SHOWS = 29;
export const STATED_CITIES = 24;

export async function getBookingCities(): Promise<{ shows: number; cities: string[]; labels: Record<string, string>; dates: Record<string, string> }> {
  const shows = (await getShows())
    .filter((s) => isTourConcert(s) && s.city)
    .filter((s) => s.date.slice(0, 10) >= YEAR_START && s.date.slice(0, 10) <= YEAR_CUTOFF)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const cities = [...new Set(shows.map((s) => s.city.trim()))];
  const labels = Object.fromEntries(shows.map((s) => [s.city.trim(), showLabel(s)]));
  const dates = Object.fromEntries(shows.map((s) => [s.city.trim(), s.date.slice(0, 10)]));
  return { shows: shows.length, cities, labels, dates };
}
