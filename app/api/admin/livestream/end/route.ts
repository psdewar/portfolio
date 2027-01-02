import { NextRequest, NextResponse } from "next/server";
import { holdRoom, liftHold, noteChannels } from "../../../../lib/live-chat";
import {
  closeLeftovers,
  closePlatforms,
  closedChannels,
  forgetEnd,
  logRelayError,
  noteSenderStopped,
  rememberEnd,
  sentOnlyChannels,
  within,
} from "../../../../lib/livestream";
import { getStreamStatus } from "../../../../lib/live";
import { getAdminRole } from "../../../../lib/admin-page";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// A few tries: without the saved End, a chat server that then fails lets a returning camera go public.
async function keepEnd(path: "live" | "rehearsal"): Promise<boolean> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await within(rememberEnd(path), Date.now() + 2500);
      return true;
    } catch (e) {
      logRelayError(`remember end ${path}`, e);
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return false;
}

/** After End: which channels their platform says are closed, and which have no platform to ask. */
export async function GET(request: NextRequest) {
  if ((await getAdminRole()) !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "public" && kind !== "practice") {
    return NextResponse.json({ error: "Invalid stream" }, { status: 400 });
  }
  const path = kind === "public" ? "live" : "rehearsal";
  // The page asks because something was left open. While End still holds, it is tried again.
  const room = await getStreamStatus(path);
  const [closed, sentOnly] = await Promise.all([
    room.held || room.unreachable ? closeLeftovers(path, room) : closedChannels(path),
    sentOnlyChannels(path),
  ]);
  // `of` says which live this answers for.
  return NextResponse.json({ closed, sentOnly, of: room.endedAt });
}

/** "Allow a new live": lifts what End holds, once the camera has stopped. */
export async function DELETE(request: NextRequest) {
  if ((await getAdminRole()) !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "public" && kind !== "practice") {
    return NextResponse.json({ error: "Invalid stream" }, { status: 400 });
  }
  const path = kind === "public" ? "live" : "rehearsal";
  let lifted: boolean | null = null;
  try {
    lifted = await liftHold(path);
  } catch (e) {
    logRelayError(`lift ${path}`, e);
  }
  if (lifted === false) {
    return NextResponse.json({ error: "Stop OBS or the phone app first." }, { status: 409 });
  }
  try {
    await within(forgetEnd(path), Date.now() + 3000);
  } catch (e) {
    logRelayError(`forget end ${path}`, e);
    // With the chat server away, the saved End is all that holds, so this did nothing.
    if (lifted === null) {
      return NextResponse.json({ error: "Could not reach the server. Try again." }, { status: 502 });
    }
  }
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  // Ending a live is for the owner alone.
  if ((await getAdminRole()) !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { kind } = await request.json().catch(() => ({}));
  if (kind !== "public" && kind !== "practice") {
    return NextResponse.json({ error: "Invalid stream" }, { status: 400 });
  }
  const path = kind === "public" ? "live" : "rehearsal";
  // What the relay said after an earlier End does not speak for this one.
  await within(noteSenderStopped(path, false), Date.now() + 1500).catch((e) => logRelayError(`forget sender ${path}`, e));
  try {
    // First: without the hold, the relay's next poll would start a fresh broadcast.
    await holdRoom(path, true);
  } catch (e) {
    logRelayError(`end ${path}`, e);
    return NextResponse.json(
      { error: "Could not end it, so nothing changed. Try again, or stop OBS or the phone app." },
      { status: 502 },
    );
  }
  // Marks from an earlier End do not speak for this one.
  await noteChannels(path, { youtube: null, facebook: null, instagram: null }).catch((e) => logRelayError(`clear marks ${path}`, e));
  const [saved, problems] = await Promise.all([keepEnd(path), closePlatforms(path)]);
  return NextResponse.json({ problems, unsaved: !saved });
}
