import { requireAdminPage } from "../../lib/admin-page";
import { listBookingRequests } from "../../lib/booking-requests";
import { confirmPath } from "../../lib/confirm";
import RequestsClient from "./RequestsClient";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function RequestsAdminPage() {
  if (!(await requireAdminPage("/admin/requests"))) return null;
  const rows = await listBookingRequests();
  const hostLinks = Object.fromEntries(
    rows.filter((r) => r.published_slug).map((r) => [r.id, confirmPath(r.published_slug!)]),
  );
  return <RequestsClient initialRows={rows} hostLinks={hostLinks} />;
}
