import "server-only";
import { getShowBySlug, OPEN_INVITE_SLUG } from "./shows";
import { loadBookingContext, checkSpacing } from "./booking";
import { locationError } from "./location";
import { isEmailValid } from "./email";
import type { RequestRow } from "./booking-requests";

export type PublishOutcome =
  | { ok: true; slug: string; dryRun: false }
  | { ok: true; dryRun: true; draft: Record<string, unknown> }
  | { ok: false; error: string; status: number };

// A request becomes the same input a host's confirm form sends to /api/confirm on the open invite.
export function confirmPayload(r: RequestRow) {
  return {
    slug: OPEN_INVITE_SLUG,
    name: r.name,
    email: r.email,
    phone: r.phone,
    venue: r.venue ?? "",
    address: r.address ?? "",
    city: r.city,
    region: r.region,
    date: r.show_date,
    doorTime: r.doors,
    items: r.contributions,
  };
}

export async function publishRequest(
  r: RequestRow,
  { dryRun, origin, cookie }: { dryRun: boolean; origin: string; cookie: string },
): Promise<PublishOutcome> {
  const payload = confirmPayload(r);
  if (dryRun) {
    if (!isEmailValid(payload.email)) return { ok: false, error: "Invalid email on the request.", status: 400 };
    const placeError = locationError(payload);
    if (placeError) return { ok: false, error: placeError, status: 400 };
    const invite = await getShowBySlug(OPEN_INVITE_SLUG);
    if (!invite) return { ok: false, error: "The open invite draft is missing.", status: 404 };
    const { shows } = await loadBookingContext();
    const spacing = await checkSpacing({ ...payload, doorTime: payload.doorTime, country: invite.country }, shows);
    if (!spacing.ok) return { ok: false, error: `Conflicts with ${spacing.conflict.slug} on ${spacing.conflict.date}.`, status: 409 };
    return {
      ok: true,
      dryRun: true,
      draft: { fromInvite: invite.slug, city: payload.city, region: payload.region, date: payload.date, doorTime: payload.doorTime, spacing: "ok" },
    };
  }
  const res = await fetch(`${origin}/api/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => ({}))) as { slug?: string; error?: string };
  if (!res.ok || !body.slug) return { ok: false, error: body.error || "Publish failed.", status: res.status || 500 };
  return { ok: true, slug: body.slug, dryRun: false };
}
