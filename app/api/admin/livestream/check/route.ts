import { NextRequest, NextResponse } from "next/server";
import { preflight } from "../../../../lib/preflight";
import { adminJson } from "../../../shared/admin-route";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** "Check all channels". Reads only. */
export function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "public" && kind !== "practice") {
    return Promise.resolve(NextResponse.json({ error: "Invalid stream" }, { status: 400 }));
  }
  return adminJson(request, () => preflight(kind));
}
