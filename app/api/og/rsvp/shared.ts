import { getShows, needsHostLocation, type Show } from "../../../lib/shows";
import { isShowListable } from "../../../lib/shows-shared";
import { takeScreenshot } from "../../../lib/screenshot";
import { inlineVenueImg, cleanPosterPhoto } from "../../poster/html";
import { OG_WIDE, ogWideHtml, ogWideCustomHtml } from "../../../lib/og-wide";
import { posterLineForShow } from "../../../fund/legs";

const FALLBACK_IMAGE = new URL("/Jan23OpenMicNight-08_Original.jpg", "https://peytspencer.com");

export function fallbackResponse(): Response {
  return Response.redirect(FALLBACK_IMAGE);
}

const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();

// Nights at the same venue collapse to the first date plus a count. Only
// listed shows from this night onward count, so drafts, private and cancelled
// shows never leak into a public preview. hideHost changes what is displayed,
// not the grouping.
async function sameVenueNights(show: Show): Promise<Show[]> {
  const key = (s: Show) => [s.venue, s.city, s.region].map(norm).join("|");
  const group = (await getShows()).filter(
    (s) => s.slug !== show.slug && isShowListable(s) && s.date >= show.date && key(s) === key(show),
  );
  group.push(show);
  return group.sort((a, b) => a.date.localeCompare(b.date));
}

export async function screenshotPoster(show: Show): Promise<Response> {
  try {
    // Inlining is inside the try: a custom poster naming a file that isn't
    // deployed yet throws, and a link preview must degrade to the fallback
    // image rather than 500.
    const customSrc = await inlineVenueImg(show.posterImg ?? "");
    let html: string;
    if (customSrc) {
      html = ogWideCustomHtml(customSrc);
    } else {
      const nights = show.date ? await sameVenueNights(show) : [show];
      const first = nights[0] ?? show;
      html = ogWideHtml({
        date: first.date,
        moreDates: nights.length - 1,
        doorTime: first.doorTime,
        doorLabel: first.doorLabel,
        venue: show.venue,
        venueLabel: show.venueLabel,
        posterLine: await posterLineForShow(show),
        address: show.address,
        city: show.city,
        region: show.region,
        hideHost: show.hideHost,
        invite: needsHostLocation(show),
        photoSrc: (await inlineVenueImg(show.bgImg ?? "")) || cleanPosterPhoto(),
      });
    }

    const screenshot = await takeScreenshot({
      path: "about:blank",
      viewport: { width: OG_WIDE.W, height: OG_WIDE.H },
      deviceScaleFactor: 2,
      quality: 80,
      waitForTimeout: 800,
      htmlContent: html,
    });

    return new Response(screenshot, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    });
  } catch (error) {
    console.error("OG poster failed:", error);
    return fallbackResponse();
  }
}
