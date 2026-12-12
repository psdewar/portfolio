import { getShows, getUpcomingShows, isShowUpcoming } from "../lib/shows";
import { readUtmFrom } from "../lib/utm";

export function rsvpLandingTarget(
  upcoming: { slug: string; visibility?: string | null }[],
  search: URLSearchParams,
): string | null {
  if (upcoming.length === 0) return "/support?success=no_shows";
  const rsvpable = upcoming.filter((s) => s.visibility !== "private");
  if (!search.get("submitted") && rsvpable.length === 1) {
    const qs = new URLSearchParams(readUtmFrom(search) as Record<string, string>).toString();
    return `/rsvp/${rsvpable[0].slug}${qs ? `?${qs}` : ""}`;
  }
  return null;
}

export async function rsvpProxyTarget(slug: string | null, search: URLSearchParams): Promise<string | null> {
  const all = await getShows();
  if (all.length === 0) return null;
  if (slug !== null) {
    const show = all.find((s) => s.slug === slug);
    if (show && isShowUpcoming(show)) return null;
    return rsvpLandingTarget(await getUpcomingShows(), search) ?? "/rsvp";
  }
  return rsvpLandingTarget(await getUpcomingShows(), search);
}
