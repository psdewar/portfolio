import { after, NextRequest, NextResponse } from "next/server";
import { deliverComments, logRelayError } from "../../../lib/livestream";
import type { ChatMessage } from "../../../lib/live-chat";
import { checkTwitchLogin, isConnectedChannel, isTwitchConfigured, isTwitchMessage } from "../../../lib/twitch";

export const dynamic = "force-dynamic";
// Room for a second delivery after a first that timed out.
export const maxDuration = 30;

const MAX_BODY = 64 * 1024;
const RETRY_AFTER_MS = 2000;

// The public stream comes first: a rehearsal gets the channel's chat only while nothing is live.
const deliver = (messages: ChatMessage[]) => deliverComments("twitch", messages, ["live", "rehearsal"], true);

// Comments the chat server could not take, sent with the next one that gets through. Per server instance.
const unsent: ChatMessage[] = [];
// No more than the chat server takes in one call.
const MAX_UNSENT = 200;

/** All in one call. They leave the list only once it returns, so a failure keeps them in order. */
async function sendUnsent() {
  const batch = [...unsent];
  if (batch.length === 0) return;
  await deliver(batch);
  // By value, not position: another resend may have taken some already, and the chat server drops a double.
  for (const message of batch) {
    const at = unsent.indexOf(message);
    if (at >= 0) unsent.splice(at, 1);
  }
}

/** Twitch has its answer and may not send this again, so a failed delivery is tried once more here. */
async function relayMessage(broadcasterId: string, message: ChatMessage) {
  // Unreadable login: the signature already proves Twitch sent it.
  if (!(await isConnectedChannel(broadcasterId).catch(() => true))) return;
  try {
    await deliver([message]).catch(async () => {
      await new Promise((done) => setTimeout(done, RETRY_AFTER_MS));
      await deliver([message]);
    });
  } catch (e) {
    logRelayError("twitch chat", e);
    unsent.push(message);
    unsent.splice(0, unsent.length - MAX_UNSENT);
    return;
  }
  await sendUnsent();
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
