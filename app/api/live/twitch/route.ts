import { after, NextRequest, NextResponse } from "next/server";
import { deliverComment, logRelayError } from "../../../lib/livestream";
import type { ChatMessage } from "../../../lib/live-chat";
import { checkTwitchLogin, isConnectedChannel, isTwitchConfigured, isTwitchMessage } from "../../../lib/twitch";

export const dynamic = "force-dynamic";
// Room for a second delivery after a first that timed out.
export const maxDuration = 30;

const MAX_BODY = 64 * 1024;
const RETRY_AFTER_MS = 2000;

// The public stream comes first: a rehearsal gets the channel's chat only while nothing is live.
const deliver = (message: ChatMessage) => deliverComment("twitch", message, ["live", "rehearsal"]);

/** Twitch has its answer and will not send this again, so a failed delivery is tried once more here. */
async function relayMessage(broadcasterId: string, message: ChatMessage) {
  // Unreadable login: the signature already proves Twitch sent it.
  if (!(await isConnectedChannel(broadcasterId).catch(() => true))) return;
  // Null too: a chat server that cannot be reached reads as off air.
  if (await deliver(message).catch(() => null)) return;
  await new Promise((done) => setTimeout(done, RETRY_AFTER_MS));
  // The chat server drops a double.
  await deliver(message);
}

/** Twitch EventSub webhook. The signature is the only authorisation. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new NextResponse(null, { status: 413 });
  if (!isTwitchConfigured() || !isTwitchMessage(request.headers, raw)) {
    return new NextResponse(null, { status: 403 });
  }
  const body = JSON.parse(raw);
  const type = request.headers.get("twitch-eventsub-message-type");

  if (type === "webhook_callback_verification") {
    return new Response(body.challenge, {
      headers: { "content-type": "text/plain", "content-length": String(Buffer.byteLength(body.challenge)) },
    });
  }
  if (type === "revocation") {
    // The next live relay poll subscribes again if Twitch will allow it.
    console.warn("[twitch] chat subscription revoked:", body.subscription?.status);
    // Sent off air too: finds out at once whether the whole login is gone.
    after(() => checkTwitchLogin().catch((e) => logRelayError("twitch login", e)));
  }
  const source = body.subscription?.type;
  const { event } = body;
  // A resubscription is a comment only when the viewer wrote one.
  const isComment =
    type === "notification" &&
    (source === "channel.chat.message" ||
      (source === "channel.chat.notification" && event.notice_type === "resub" && !!event.message.text));
  if (isComment) {
    const message = {
      id: event.message_id,
      ts: Date.parse(request.headers.get("twitch-eventsub-message-timestamp")!),
      author: event.chatter_user_id,
      name: event.chatter_user_name,
      text: event.message.text,
    };
    after(() => relayMessage(event.broadcaster_user_id, message).catch((e) => logRelayError("twitch chat", e)));
  }
  return new NextResponse(null, { status: 204 });
}
