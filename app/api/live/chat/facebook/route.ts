import { NextRequest, NextResponse } from "next/server";
import { isStreamPath } from "../../../../lib/live";
import { logRelayError, streamFacebookChat } from "../../../../lib/livestream";
import { isRelayAuthorized } from "../../../../lib/relay-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Stays open while Meta pushes comments. The body is the seconds to wait before asking again.
export async function GET(request: NextRequest) {
  if (!isRelayAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const path = request.nextUrl.searchParams.get("path");
  if (!path || !isStreamPath(path)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  try {
    return new Response(`${await streamFacebookChat(path, request.signal)}\n`, {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (e) {
    logRelayError(`facebook comment stream ${path}`, e);
    return NextResponse.json({ error: "Chat stream failed" }, { status: 500 });
  }
}
