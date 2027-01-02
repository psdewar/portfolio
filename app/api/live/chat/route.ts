import { after, NextRequest, NextResponse } from "next/server";
import { isStreamPath } from "../../../lib/live";
import { noteReader } from "../../../lib/live-chat";
import {
  getDisabledChannels,
  logRelayError,
  syncFacebookChat,
  syncInstagramChat,
  syncYouTubeChat,
} from "../../../lib/livestream";
import { isRelayAuthorized } from "../../../lib/relay-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// The relay waits for this answer before asking again, so a slow platform finishes afterwards.
const ANSWER_WITHIN_MS = 4000;

// Twitch pushes its comments to its own route. Instagram is read here and also pushed.
const PULLED = [
  ["youtube", syncYouTubeChat],
  ["facebook", syncFacebookChat],
  ["instagram", syncInstagramChat],
] as const;

export async function GET(request: NextRequest) {
  if (!isRelayAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const path = request.nextUrl.searchParams.get("path");
  if (!path || !isStreamPath(path)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  const disabled = await getDisabledChannels();
  const active = PULLED.filter(([channel]) => !disabled.has(channel));
  const platforms: Partial<Record<(typeof PULLED)[number][0], number>> = {};
  let failed = 0;
  const all = Promise.all(
    active.map(async ([channel, sync]) => {
      try {
        const read = await sync(path);
        // A turn not yet due says nothing about the reader, so any mark stays.
        if (read === null) return;
        if (read !== "down") platforms[channel] = read;
        await noteReader(path, channel, read === "down");
      } catch (e) {
        await noteReader(path, channel, true);
        failed++;
        logRelayError(`${channel} chat ${path}`, e);
      }
    }),
  );
  after(() => all);
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([all, new Promise((resolve) => (timer = setTimeout(resolve, ANSWER_WITHIN_MS)))]);
  clearTimeout(timer);
  if (failed && failed === active.length) {
    return NextResponse.json({ error: "Chat sync failed" }, { status: 500 });
  }
  const inserted = Object.values(platforms).reduce((sum, n) => sum + n, 0);
  return NextResponse.json({ inserted, platforms });
}
