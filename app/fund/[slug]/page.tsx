import projectsData from "../../../data/projects.json";
import { notFound } from "next/navigation";
import { ProjectView } from "../ProjectView";
import { TripFund } from "../TripFund";
import PrivateNudgeToast from "../PrivateNudgeToast";
import HashScroll from "../HashScroll";
import HashGuard from "../HashGuard";
import ArtistIntro from "../../components/ArtistIntro";
import {
  getLeg,
  getLegs,
  toFundView,
  FUND_LEGS,
  type FundBooked,
  type FundRegion,
} from "../legs";
import {
  getShows,
  isShowOnTrip,
  isShowDraft,
  needsHostLocation,
  getVenueLabel,
  isResidence,
} from "../../lib/shows";
import { confirmPath } from "../../lib/confirm";
import { getFundingStats } from "../../lib/funding";
import {
  doorTimeMinutes,
  isDatePast,
  parseLocalDate,
  shortMonth,
} from "../../lib/dates";
import { regionColloquial, regionName } from "../../lib/region-colloquial";
import { getFeaturedGalleryItems } from "../../api/shared/moments";
import type { Metadata, Viewport } from "next";

// Use ISR with 1 hour TTL + on-demand revalidation from webhooks
export const revalidate = 3600;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const isOpenNight = (
  s: Awaited<ReturnType<typeof getShows>>[number],
  slug: string,
  today: string,
) =>
  s.leg === slug &&
  isShowDraft(s) &&
  needsHostLocation(s) &&
  s.status !== "cancelled" &&
  s.date >= today;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  const fund = toFundView(await getLeg(slug));
  if (fund) {
    const title = `Support my rap concert tour for all ages in ${fund.destination}`;
    const description = `From The Ground Up: My Path of Growth and the Principles that Connect Us by rapper and software engineer Peyt Spencer`;
    const url = `https://peytspencer.com/fund/${fund.slug}`;
    const today = new Date().toISOString().slice(0, 10);
    // The picture lists the open nights, so the words under it make the same ask.
    const shareTitle = (await getShows()).some((s) => isOpenNight(s, slug, today))
      ? `Host my rap concert for all ages in ${fund.destination}`
      : title;
    return {
      title,
      description,
      alternates: { canonical: url },
      openGraph: {
        type: "website",
        url,
        title: shareTitle,
        description,
        images: [
          {
            url: `https://peytspencer.com/api/og/fund/${fund.slug}`,
            alt: shareTitle,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: shareTitle,
        images: [`https://peytspencer.com/api/og/fund/${fund.slug}`],
      },
    };
  }

  const projects = projectsData as Record<string, any>;
  const project = projects[slug];

  if (!project) {
    return { title: "Project Not Found" };
  }

  const title = project.title;
  const description =
    project.tagline ||
    `Support ${project.title} - an independent project by Peyt Spencer`;
  const ogImage = `https://peytspencer.com/api/og/fund/${slug}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

function displayVenue(label: string, city: string, region: string): string {
  const trimmed = label
    .replace(new RegExp(`,\\s*${city}(,\\s*${region})?$`, "i"), "")
    .trim();
  const shouting =
    trimmed === trimmed.toUpperCase() && /[A-Z]{3,}/.test(trimmed);
  return shouting
    ? trimmed.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())
    : trimmed;
}

function joinAnd(items: string[]): string {
  return items.length > 1
    ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
    : items[0];
}

function lastCluster(dates: string[]): string[] {
  if (dates.length === 0) return [];
  const cluster = [dates[dates.length - 1]];
  for (let i = dates.length - 2; i >= 0; i--) {
    const gapDays =
      (parseLocalDate(cluster[0]).getTime() -
        parseLocalDate(dates[i]).getTime()) /
      86400000;
    if (gapDays > 14) break;
    cluster.unshift(dates[i]);
  }
  return cluster;
}

// Positive number up to 10000 with at most 2 decimals; anything else is ignored.
function parseHonorarium(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !/^\d{1,5}(\.\d{1,2})?$/.test(raw)) return undefined;
  const n = Number(raw);
  return n > 0 && n <= 10000 ? raw : undefined;
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    success?: string;
    nudge?: string;
    og?: string;
    utm_source?: string;
    utm_content?: string;
    honorarium?: string;
  }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const fund = toFundView(await getLeg(slug));
  if (fund) {
    // Date and venue come from the real shows tagged into this leg; the leg's
    // authored `booked` is only a fallback until shows are linked. Private
    // shows are fine here (the page is unlisted), and so are unlisted bookings:
    // isShowOnTrip keeps every real stop and only drops drafts and cancellations.
    const shows = await getShows();
    const galleryItems = await getFeaturedGalleryItems(slug);
    const today = new Date().toISOString().slice(0, 10);
    const legShows = shows
      .filter((s) => s.leg === slug && isShowOnTrip(s))
      .sort(
        (a, b) =>
          new Date(a.date).getTime() - new Date(b.date).getTime() ||
          doorTimeMinutes(a.doorTime) - doorTimeMinutes(b.doorTime),
      );
    const toBooked = (s: (typeof shows)[number]): FundBooked => {
      // A home is named only until its night has passed.
      const venue = s.hideHost || (isResidence(s) && isDatePast(s.date))
        ? `${s.city}, ${s.region}`
        : isResidence(s)
          ? s.venueLabel || `${s.city}, ${s.region}`
          : (getVenueLabel(s) ?? s.venue ?? s.city);
      return {
        slug: s.slug,
        venue: displayVenue(venue, s.city, s.region),
        city: s.city,
        guestSet: !!s.guestSet,
        eventName: s.eventName ?? null,
        place: [s.city, s.region].filter(Boolean).join(", "),
        date: s.date,
        doorTime: s.doorTime,
        private: s.visibility === "private",
      };
    };
    const openInvites: FundBooked[] = shows
      .filter((s) => isOpenNight(s, slug, today))
      .map((s) => ({
        venue: "Open",
        date: s.date,
        hostHref: confirmPath(s.slug),
      }));
    const derived: FundBooked[] = [
      ...legShows.map(toBooked),
      ...openInvites,
    ].sort(
      (a, b) =>
        (a.date ?? "").localeCompare(b.date ?? "") ||
        Number(!!a.hostHref) - Number(!!b.hostHref) ||
        doorTimeMinutes(a.doorTime) - doorTimeMinutes(b.doorTime),
    );
    const booked = derived.length ? derived : fund.booked;

    const legs = await getLegs();
    const legNotes = (legSlug: string) =>
      (legs.find((l) => l.slug === legSlug)?.fund?.previousTrips ?? []).flatMap(
        (t) => (t.note ? [{ label: t.label, note: t.note }] : []),
      );
    const legRanges = new Map<
      string,
      { start: string; end: string; destination: string; shortName: string }
    >();
    for (const l of legs) {
      if (!l.fund) continue;
      const dates = shows
        .filter((s) => s.leg === l.slug && isShowOnTrip(s))
        .map((s) => s.date)
        .sort();
      const cluster = lastCluster(dates);
      if (cluster.length) {
        legRanges.set(l.slug, {
          start: cluster[0],
          end: cluster[cluster.length - 1],
          destination: l.fund.destination,
          shortName: l.fund.shortName,
        });
      }
    }
    const page = legRanges.get(slug);
    const pageDone = Boolean(page && page.end < today);
    const otherRanges = [...legRanges.entries()].filter(([s]) => s !== slug);
    const byStart = (
      a: (typeof otherRanges)[number],
      b: (typeof otherRanges)[number],
    ) => a[1].start.localeCompare(b[1].start);
    const nextCandidate = pageDone
      ? otherRanges.filter(([, r]) => r.end >= today).sort(byStart)[0]
      : page
        ? otherRanges.filter(([, r]) => r.start > page.end).sort(byStart)[0]
        : undefined;
    const nextLabel: "Up next" | "After this" = pageDone
      ? "Up next"
      : "After this";
    const pageStart = page?.start ?? "9999-12-31";
    const prevCandidate = otherRanges
      .filter(([, r]) => r.start < pageStart)
      .sort((a, b) => byStart(b, a))[0];
    const prevStops = prevCandidate
      ? shows
          .filter((s) => s.leg === prevCandidate[0] && isShowOnTrip(s))
          .sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              doorTimeMinutes(a.doorTime) - doorTimeMinutes(b.doorTime),
          )
          .map(toBooked)
      : [];
    const prevTrip =
      prevCandidate && prevStops.some((b) => b.date && isDatePast(b.date))
        ? {
            slug: prevCandidate[0],
            destination: prevCandidate[1].destination,
            shortName: prevCandidate[1].shortName,
            stops: prevStops,
            notes: legNotes(prevCandidate[0]),
          }
        : undefined;
    const pastShows = shows
      .filter((s) => isShowOnTrip(s) && !s.guestSet && isDatePast(s.date))
      .sort((a, b) => a.date.localeCompare(b.date));
    const toRegion = (name: string, list: typeof pastShows): FundRegion => {
      const cities = new Map<string, number>();
      const months: string[] = [];
      for (const s of list) {
        cities.set(s.city, (cities.get(s.city) ?? 0) + 1);
        const month = shortMonth(s.date);
        if (!months.includes(month)) months.push(month);
      }
      return {
        name,
        cities: [...cities].map(([city, n]) => (n > 1 ? `${city} x${n}` : city)),
        months: joinAnd(months),
      };
    };
    const nameByKey = new Map<string, string>();
    const regions = new Map<
      string,
      { name: string; shows: typeof pastShows; codes: string[] }
    >();
    for (const s of pastShows) {
      const key = s.leg ?? regionColloquial(s.city, s.region);
      const name =
        nameByKey.get(key) ??
        legs.find((l) => l.slug === s.leg)?.fund?.destination ??
        regionColloquial(s.city, s.region);
      nameByKey.set(key, name);
      const r = regions.get(name) ?? { name, shows: [], codes: [] };
      r.shows.push(s);
      if (!r.codes.includes(s.region)) r.codes.push(s.region);
      regions.set(name, r);
    }
    const upcomingShows = legShows.filter(
      (s) => !s.guestSet && !isDatePast(s.date),
    );
    const soFar = {
      count: pastShows.length,
      regions: [...regions.values()].map((r): FundRegion => {
        const plain = r.codes.map(regionName);
        const name = plain.some((n) => r.name.includes(n))
          ? r.name.replace(/^the /, "")
          : joinAnd(plain);
        return toRegion(name, r.shows);
      }),
      next:
        upcomingShows.length > 0
          ? toRegion(fund.destination, upcomingShows)
          : undefined,
      since: pastShows[0]?.date
        ? new Date(`${pastShows[0].date}T00:00:00`).toLocaleDateString(
            "en-US",
            { month: "long", year: "numeric" },
          )
        : undefined,
    };
    const tripCard = nextCandidate
      ? {
          slug: nextCandidate[0],
          destination: nextCandidate[1].destination,
          label: nextLabel,
        }
      : prevTrip
        ? {
            slug: prevTrip.slug,
            destination: prevTrip.destination,
            label: "Before this" as const,
          }
        : undefined;
    const bookedNights = new Set(legShows.map((s) => s.date));
    const openNights = new Set(
      openInvites
        .map((i) => i.date)
        .filter((d): d is string => !!d && !bookedNights.has(d)),
    );
    const needsHosts =
      openNights.size > 0 && openNights.size >= bookedNights.size;
    const hostCommunity =
      sp.utm_source === "email" && needsHosts && sp.og !== "true"
        ? sp.utm_content || undefined
        : undefined;
    return (
      <>
        {sp?.nudge === "private" && (
          <PrivateNudgeToast destination={fund.destination} />
        )}
        <HashGuard />
        <HashScroll />
        <TripFund
          leg={{ ...fund, booked }}
          intro={<ArtistIntro tourStops={false} skipVideoIds={["concert-where-i-wanna-be"]} />}
          og={sp?.og === "true"}
          initialHonorarium={parseHonorarium(sp?.honorarium)}
          nextTrip={tripCard}
          prevTrip={prevTrip}
          pastNotes={pageDone ? legNotes(slug) : undefined}
          soFar={soFar}
          galleryItems={galleryItems}
          hostCommunity={hostCommunity}
        />
      </>
    );
  }

  const projects = projectsData as Record<string, any>;
  const project = projects[slug];
  if (!project) {
    notFound();
  }
  // Use cached stats with 60s TTL for better performance
  const [stats, galleryItems] = await Promise.all([
    getFundingStats(project.slug),
    getFeaturedGalleryItems(),
  ]);
  const success = sp?.success === "1" || sp?.success === "true";
  return (
    <ProjectView
      project={project}
      stats={stats}
      success={success}
      galleryItems={galleryItems}
    />
  );
}

// Pre-generate seed leg and project slugs (SSG); chorus-created legs render
// on demand via dynamicParams (Next default).
export function generateStaticParams() {
  const legParams = Object.keys(FUND_LEGS).map((slug) => ({ slug }));
  const projectParams = Object.values(projectsData).map((p: any) => ({
    slug: p.slug,
  }));
  return [...legParams, ...projectParams];
}
