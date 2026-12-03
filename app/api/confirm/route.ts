import { NextRequest, NextResponse } from "next/server";
import { publishEventbrite } from "../../lib/eventbrite";
import {
  getShowBySlug,
  isShowListed,
  needsHostLocation,
  OPEN_INVITE_SLUG,
  type Show,
} from "../../lib/shows";
import { verifySlug } from "../../lib/confirm";
import { isEmailValid } from "../../lib/email";
import { locationError } from "../../lib/location";
import { CORE_ITEMS, COVER_ITEMS, TICKET_SALES_ITEM } from "../../lib/sponsor";
import { DOOR_TIMES } from "../../lib/door-times";
import { isRealIsoDate } from "../../lib/dates";
import { isAdminAuthorized } from "../shared/admin-auth";
import { checkRateLimit, getClientIP } from "../shared/rate-limit";
import { CHORUS_TOKEN, chorusFetch } from "../../lib/chorus";
import {
  checkSpacing,
  conflictBody,
  deleteSponsors,
  loadBookingContext,
  openDoorTimes,
  resolveLeg,
  type BookingCandidate,
} from "../../lib/booking";

export const maxDuration = 30;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Date/time can change at confirmation ("in case we change our minds"); fall
// back to the draft's values when the form omits them. A location-less draft
// takes the typed place, or the stored one until the host enters it.
function bookingCandidate(show: Show, input: Record<string, unknown>): BookingCandidate {
  const date = text(input.date) || show.date;
  const doorTime = text(input.doorTime) || show.doorTime;
  if (!needsHostLocation(show)) return { ...show, date, doorTime };
  const typed = {
    venue: text(input.venue),
    address: text(input.address),
    city: text(input.city),
    region: text(input.region),
  };
  const place = Object.values(typed).some(Boolean)
    ? typed
    : { venue: show.venue, address: show.address, city: show.city, region: show.region };
  return {
    ...place,
    country: text(input.country) || show.country || "US",
    date,
    doorTime,
    leg: show.leg,
  };
}

interface Sponsor {
  showSlug?: string;
  submittedAt?: string;
  name?: string;
  email?: string;
  phone?: string;
  role?: string;
  items?: string[];
}

// Write the sponsor's contact onto the show's host record: PATCH the existing
// host (matched by showSlug + submittedAt) if it exists, else POST a fresh one.
async function upsertHost(
  slug: string,
  contact: { name: string; email: string; phone: string },
  show: { city: string; region: string; country?: string | null; date: string; doorTime: string },
  items: string[] | undefined,
) {
  let host: Sponsor | undefined;
  try {
    const res = await chorusFetch("sponsors", { cache: "no-store" });
    if (res.ok) {
      const sponsors: Sponsor[] = await res.json();
      host = sponsors.find((s) => s.showSlug === slug && s.role === "host");
    }
  } catch {
    // fall through to POST
  }

  const nextItems = items ?? host?.items ?? [];

  if (host?.submittedAt) {
    await chorusFetch("sponsors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        showSlug: slug,
        submittedAt: host.submittedAt,
        ...contact,
        date: show.date,
        doorTime: show.doorTime,
        items: nextItems,
      }),
    });
    return;
  }

  await chorusFetch("sponsors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      showSlug: slug,
      role: "host",
      ...contact,
      city: show.city,
      region: show.region,
      country: show.country || "US",
      date: show.date,
      doorTime: show.doorTime,
      items: nextItems,
    }),
  });
}

async function retireDraft(slug: string) {
  await deleteSponsors(slug).catch((e) => console.error("[confirm] sponsor cleanup failed:", e));
  await chorusFetch("shows", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug }),
  });
}

export async function GET(request: NextRequest) {
  if (!CHORUS_TOKEN) return NextResponse.json({ error: "Not configured" }, { status: 500 });

  const params = request.nextUrl.searchParams;
  const slug = params.get("slug");
  const admin = await isAdminAuthorized(request);
  const authorized = slug && (admin || verifySlug(slug, params.get("sig") ?? undefined));
  if (!authorized) {
    return NextResponse.json({ error: "Invalid or expired link" }, { status: 403 });
  }

  const query: Record<string, string> = Object.fromEntries(params);
  if (query.date && !isRealIsoDate(query.date)) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  if (query.doorTime && !DOOR_TIMES.includes(query.doorTime)) delete query.doorTime;
  if (!admin && slug === OPEN_INVITE_SLUG) {
    const rate = checkRateLimit(getClientIP(request), "booking-check", { windowMs: 10 * 60 * 1000, maxRequests: 60 });
    if (!rate.allowed) {
      return NextResponse.json({ error: "Too many requests. Try again in a few minutes." }, { status: 429 });
    }
    for (const key of ["venue", "address", "city", "region"]) if (key in query) query[key] = query[key].trim().slice(0, 200);
    if ("country" in query) query.country = query.country.trim().slice(0, 2);
  }

  const show = await getShowBySlug(slug);
  if (!show) return NextResponse.json({ error: "Show not found" }, { status: 404 });

  const { shows } = await loadBookingContext();
  const spacing = await openDoorTimes(bookingCandidate(show, query), shows);
  return NextResponse.json(spacing, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!CHORUS_TOKEN) return NextResponse.json({ error: "Not configured" }, { status: 500 });

  try {
    let {
      slug,
      sig,
      name,
      email,
      phone,
      date,
      doorTime,
      venue,
      address,
      city,
      region,
      country,
      items,
      website,
    } = await request.json();
    // The host confirms via a signed link; the artist can confirm their own drafts
    // straight from the admin (cookie auth), so no signature roundtrip is needed there.
    const admin = await isAdminAuthorized(request);
    const authorized = slug && (admin || verifySlug(slug, sig));
    if (!authorized) {
      return NextResponse.json({ error: "Invalid or expired link" }, { status: 403 });
    }
    // Public /book (the open invite, no signed draft behind it): honeypot (silent success) and a per-IP limit.
    // /book allows up to 4 dates, so the limit leaves room for a retry or a shared IP.
    const openPublic = !admin && slug === OPEN_INVITE_SLUG;
    if (openPublic) {
      if (website) return NextResponse.json({ ok: true, slug });
      const rate = checkRateLimit(getClientIP(request), "booking", { windowMs: 10 * 60 * 1000, maxRequests: 12 });
      if (!rate.allowed) {
        return NextResponse.json({ error: "Too many requests. Try again in a few minutes." }, { status: 429 });
      }
    }
    if (!name?.trim() || !isEmailValid(email || "")) {
      return NextResponse.json({ error: "Add your name and a valid email." }, { status: 400 });
    }

    // Public /book posts to the open invite with no signed draft behind it, so validate on the server
    // the way the old booking action did; per-draft links and admin keep their draft fallbacks.
    if (openPublic) {
      const cap = (v: unknown) => String(v ?? "").trim().slice(0, 200);
      name = cap(name);
      email = cap(email);
      phone = cap(phone);
      date = cap(date);
      doorTime = cap(doorTime);
      venue = cap(venue);
      address = cap(address);
      city = cap(city);
      region = cap(region);
      country = cap(country).slice(0, 2) || "US";
      items = [...CORE_ITEMS, ...COVER_ITEMS, TICKET_SALES_ITEM].filter((item) => Array.isArray(items) && items.includes(item));
      const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
      if (phone.replace(/\D/g, "").length < 7) return bad("Enter a phone number where I can reach you.");
      if (!isRealIsoDate(date) || date < new Date().toISOString().slice(0, 10)) return bad("Pick a date that has not passed.");
      if (!DOOR_TIMES.includes(doorTime)) return bad("Pick a door time.");
    }
    const nextItems = Array.isArray(items)
      ? Array.from(new Set(items.filter((item): item is string => typeof item === "string")))
      : undefined;

    const show = await getShowBySlug(slug);
    if (!show) return NextResponse.json({ error: "Show not found" }, { status: 404 });

    const candidate = bookingCandidate(show, { date, doorTime, venue, address, city, region, country });
    const { date: nextDate, doorTime: nextDoorTime } = candidate;
    const { shows, legs } = await loadBookingContext();
    const contact = { name: name.trim(), email: email.trim(), phone: (phone || "").trim() };

    // A location-less draft (opaque "draft-N" slug): the host supplies the location,
    // so spawn a fresh location-derived show (chorus mints the city-region slug).
    // The open invite stays for the next host; a pending booking is retired.
    if (needsHostLocation(show)) {
      const loc = {
        venue: (venue || "").trim(),
        address: (address || "").trim(),
        city: (city || "").trim(),
        region: (region || "").trim(),
      };
      const error = locationError(loc);
      if (error) {
        return NextResponse.json({ error }, { status: 400 });
      }

      const spacing = await checkSpacing(candidate, shows);
      if (!spacing.ok) {
        return NextResponse.json(conflictBody(await openDoorTimes(candidate, shows)), { status: 409 });
      }

      const spawned: Show = {
        ...show,
        leg: await resolveLeg(candidate, shows, legs),
        city: loc.city,
        region: loc.region,
        country: (country || show.country || "US").trim(),
        venue: loc.venue || null,
        address: loc.address || null,
        date: nextDate,
        doorTime: nextDoorTime,
        stage: "booked",
        visibility: show.visibility === "draft" ? "public" : show.visibility || "public",
        eventbriteId: null,
      };

      // chorus mints a fresh slug + id, so the draft's must not ride along —
      // a duplicate "slug" key would shadow the minted one on read-back.
      const createBody: Record<string, unknown> = { ...spawned };
      delete createBody.slug;
      delete createBody.id;

      const created = await chorusFetch("shows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createBody),
      });
      if (!created.ok) {
        return NextResponse.json(
          { error: (await created.text()) || "Failed to book" },
          { status: created.status },
        );
      }
      const newSlug = ((await created.json()) as { slug: string }).slug;

      const bookedShow: Show = { ...spawned, slug: newSlug };
      await upsertHost(newSlug, contact, bookedShow, nextItems);
      if (slug !== OPEN_INVITE_SLUG) await retireDraft(slug);

      const eventbrite =
        !isShowListed(spawned) || spawned.visibility === "private"
          ? undefined
          : await publishEventbrite(bookedShow);

      return NextResponse.json({ ok: true, slug: newSlug, eventbrite });
    }

    const booked = { ...show, date: nextDate, doorTime: nextDoorTime };

    const spacing = await checkSpacing(candidate, shows);
    if (!spacing.ok) {
      return NextResponse.json(conflictBody(await openDoorTimes(candidate, shows)), { status: 409 });
    }

    await upsertHost(slug, contact, booked, nextItems);

    // Publish: advance the lifecycle to booked. Keep access (private stays private);
    // a legacy "draft" visibility becomes public.
    const visibility = show.visibility === "draft" ? "public" : show.visibility;
    const patch = await chorusFetch("shows", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, stage: "booked", visibility, date: nextDate, doorTime: nextDoorTime }),
    });
    if (!patch.ok) {
      return NextResponse.json(
        { error: (await patch.text()) || "Failed to publish" },
        { status: patch.status },
      );
    }

    // Eventbrite was deferred at creation, so create it now. Same rule as /api/shows:
    // drafts defer, private and unlisted never publish.
    const nextShow = { ...booked, stage: "booked" as const, visibility };
    const eventbrite =
      !isShowListed(nextShow) || visibility === "private"
        ? undefined
        : await publishEventbrite(nextShow);

    return NextResponse.json({ ok: true, slug, eventbrite });
  } catch (error) {
    console.error("[confirm] POST error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
