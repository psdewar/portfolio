import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthorized } from "../../../shared/admin-auth";
import { getBookingRequest, transitionBookingRequest, updateBookingRequest } from "../../../../lib/booking-requests";
import { publishRequest } from "../../../../lib/booking-request-publish";

type Action = "touch" | "archive" | "publish";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminAuthorized(request))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { action, dryRun } = (await request.json()) as { action: Action; dryRun?: boolean };
  const row = await getBookingRequest(id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (action === "touch") {
    const moved = await transitionBookingRequest(id, ["requested"], { status: "touched", touched_at: new Date().toISOString() });
    if (!moved) return NextResponse.json({ error: "Already touched." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (action === "archive") {
    const moved = await transitionBookingRequest(id, ["requested", "touched"], { status: "archived" });
    if (!moved) return NextResponse.json({ error: "Already published, publishing or archived." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (action === "publish") {
    if (row.status !== "touched") return NextResponse.json({ error: "Touch base first." }, { status: 409 });
    const opts = { dryRun: !!dryRun, origin: request.nextUrl.origin, cookie: request.headers.get("cookie") || "" };
    if (dryRun) {
      const out = await publishRequest(row, opts);
      return out.ok ? NextResponse.json(out) : NextResponse.json({ error: out.error }, { status: out.status });
    }
    const claimed = await transitionBookingRequest(id, ["touched"], { status: "publishing" });
    if (!claimed) return NextResponse.json({ error: "Already being published." }, { status: 409 });
    try {
      const out = await publishRequest(claimed, opts);
      if (!out.ok) {
        await updateBookingRequest(id, { status: "touched" });
        return NextResponse.json({ error: out.error }, { status: out.status });
      }
      if (!out.dryRun) await updateBookingRequest(id, { status: "published", published_slug: out.slug });
      return NextResponse.json(out);
    } catch (err) {
      await updateBookingRequest(id, { status: "touched" });
      throw err;
    }
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
