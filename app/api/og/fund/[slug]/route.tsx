import { NextRequest } from "next/server";
import { getLeg } from "../../../../fund/legs";
import { isDatePast } from "../../../../lib/dates";
import { getShows, isShowOnTrip } from "../../../../lib/shows";
import { takeScreenshot } from "../../../../lib/screenshot";
import { OG_CACHE_CONTROL, storedPicture } from "../../stored";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PROJECT_FALLBACK = new URL(
  "/images/covers/fund-next-single-cover.jpg",
  "https://peytspencer.com",
);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const leg = await getLeg(slug);
  if (!leg) return Response.redirect(PROJECT_FALLBACK);

  const base = process.env.OG_BASE_URL || new URL(request.url).origin;
  try {
    // What the capture prints: the trip, its shows and, once it is over, the
    // running totals across every trip.
    const shows = (await getShows())
      .filter((s) => s.leg === leg.slug || (isShowOnTrip(s) && isDatePast(s.date)))
      .map((s) => [s, isDatePast(s.date)]);
    const picture = await storedPicture(
      [leg, shows],
      () =>
        takeScreenshot({
          path: `${base}/fund/${leg.slug}`,
          selector: ".bf-root--og",
          viewport: { width: 450, height: 800 },
          deviceScaleFactor: 2,
          quality: 74,
          waitForTimeout: 3000,
        }),
      `fund-${leg.slug}`,
    );
    return new Response(picture, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": OG_CACHE_CONTROL,
      },
    });
  } catch (error) {
    console.error("Fund OG screenshot failed:", error);
    return Response.redirect(new URL("/og/home.jpg", "https://peytspencer.com"));
  }
}
