import { NextRequest, NextResponse } from "next/server";
import { noteChannels } from "../../../../lib/live-chat";
import { logRelayError, restartInstagram } from "../../../../lib/livestream";
import { getAdminRole } from "../../../../lib/admin-page";

export const dynamic = "force-dynamic";

/** "Start Instagram again", after Instagram ended its live under a camera that is still sending. */
export async function POST(request: NextRequest) {
  // A new live can notify followers: for the owner alone.
  if ((await getAdminRole()) !== "owner") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { kind } = await request.json().catch(() => ({}));
  if (kind !== "public" && kind !== "practice") {
    return NextResponse.json({ error: "Invalid stream" }, { status: 400 });
  }
  const path = kind === "public" ? "live" : "rehearsal";
  try {
    await restartInstagram(path);
  } catch (e) {
    logRelayError(`restart instagram ${path}`, e);
    return NextResponse.json({ error: "Could not start it. Try again." }, { status: 502 });
  }
  // The old "ended" note goes now, not at the next poll.
  await noteChannels(path, { instagram: null }).catch((e) => logRelayError(`clear marks ${path}`, e));
  return NextResponse.json({ ok: true });
}
