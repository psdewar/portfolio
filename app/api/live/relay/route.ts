import { after, NextRequest, NextResponse } from "next/server";
import { getStreamStatus, isStreamPath, type StreamPath } from "../../../lib/live";
import { holdRoom, noteChannels, type ChannelNotes } from "../../../lib/live-chat";
import { formatRelayV2, parseGap, parseRelayState, parseSignal, type Channel } from "../../../lib/live-network";
import { isRelayAuthorized } from "../../../lib/relay-auth";
import {
  closeLeftovers,
  closePlatforms,
  endRemembered,
  endStrayLives,
  goLive,
  keepInstagramLine,
  logRelayError,
  noteSenderStopped,
  outliveEnd,
  rehearseChat,
  relayOutputs,
  type InstagramSeen,
  rememberEnd,
  renewEnd,
  saveRelayStatus,
  saveSignal,
  settleNotes,
  within,
} from "../../../lib/livestream";

export const dynamic = "force-dynamic";
// For an Instagram create still waiting after the reply. The reply itself takes PREPARE_MS.
export const maxDuration = 60;

// The server script gives up after 10 seconds. The holds around this take up to 2 each.
const PREPARE_MS = 5500;
const STORE_MS = 2000;

type Preparing = { until: number; notes: ChannelNotes; pending: Promise<unknown>[]; seen: InstagramSeen };

// Sending or trying again: either way the relay holds an address for it.
const sendingTo = (state: string | null) => new Set(parseRelayState(state ?? "")?.map((report) => report.platform as Channel));

// v1 is what the deployed server script reads: bare wide URLs, one per line.
async function relayBody(path: StreamPath, params: URLSearchParams, preparing: Preparing): Promise<string> {
  if (params.get("v") !== "2") {
    const outputs = await relayOutputs(path, preparing);
    return outputs.length ? `${outputs.map((o) => o.url).join("\n")}\n` : "";
  }
  const state = params.get("state");
  preparing.seen.healthy = !!parseRelayState(state ?? "")?.some((r) => r.platform === "instagram" && r.state === "sending");
  const [outputs] = await Promise.all([
    relayOutputs(path, { tall: true, sending: sendingTo(state), ...preparing }),
    state === null
      ? null
      : within(saveRelayStatus(path, state), preparing.until).catch((e) => logRelayError("relay status", e)),
  ]);
  return formatRelayV2(outputs);
}

// Null when the chat server cannot be reached.
const isEnded = (path: StreamPath) =>
  holdRoom(path, false).catch((e) => {
    logRelayError("ask hold", e);
    return null;
  });

/** `ended` stops every sender. v1 has no word for it, so it gets no outputs. */
async function endedBody(path: StreamPath, params: URLSearchParams): Promise<string> {
  if (params.get("v") !== "2") return "";
  const state = params.get("state");
  if (state !== null) {
    await within(saveRelayStatus(path, state), Date.now() + STORE_MS).catch((e) => logRelayError("relay status", e));
  }
  // A run told before, now running nothing: the page may say our video stopped.
  if (state === "" && params.get("ended") === "1") {
    after(() => noteSenderStopped(path, true).catch((e) => logRelayError("note sender stopped", e)));
  }
  return "ok\nended\n";
}

function reply(body: string) {
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

// Not "ok": the relay keeps the list it has.
const notReady = () => new Response("not ready", { status: 503 });

// A public rehearsal withheld wins over a reply that cannot be built: an empty list stops its senders.
const notBuilt = (path: StreamPath, params: URLSearchParams, { seen }: Preparing) =>
  path === "rehearsal" && seen.withheld ? reply(params.get("v") === "2" ? "ok\n" : "") : notReady();

const closeHeld = async (path: StreamPath) => closeLeftovers(path, await getStreamStatus(path));

/** End was pressed while channels were being set up: close what was made. Only reads the hold. */
async function closeIfEnded(path: StreamPath): Promise<boolean> {
  const room = await getStreamStatus(path);
  // Not knowing is not "no": the relay keeps the list it has.
  if (room.unreachable) throw new Error("chat server unreachable");
  if (!room.held) return false;
  after(() => closePlatforms(path));
  return true;
}

/** After the reply: what was still being set up, then what was learned about each channel. */
async function finish(path: StreamPath, { pending, notes }: Pick<Preparing, "pending" | "notes">) {
  if (pending.length) {
    await Promise.allSettled(pending);
    const room = await getStreamStatus(path);
    if (room.unreachable ? await endRemembered(path) : room.held) await closePlatforms(path);
  }
  // Unread notes cost the "ended" word, never the other notes.
  await settleNotes(path, notes).catch((e) => logRelayError("settle notes", e));
  if (Object.keys(notes).length) await noteChannels(path, notes);
}

/** Instagram's slow work, apart, so it holds back no other channel's notes. */
async function finishInstagram(path: StreamPath, { seen }: Preparing) {
  if (!seen.slow) return;
  await finish(path, { notes: await seen.slow, pending: [seen.slow] });
}

const finishLater = (path: StreamPath, preparing: Preparing) =>
  after(() => finishInstagram(path, preparing).catch((e) => logRelayError("finish instagram", e)));

export async function GET(request: NextRequest) {
  if (!isRelayAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const path = request.nextUrl.searchParams.get("path");
  if (!path || !isStreamPath(path)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }
  const params = request.nextUrl.searchParams;
  // A check that the site answers, with no camera behind it: nothing is noted or made.
  if (params.get("check") === "1") return reply(params.get("v") === "2" ? "ok\n" : "");
  const preparing: Preparing = { until: Date.now() + PREPARE_MS, notes: {}, pending: [], seen: {} };
  const asked = Date.now();
  after(() => endStrayLives(path).catch((e) => logRelayError("end stray instagram lives", e)));
  // Asked on every poll: it is also how the chat server knows the camera is still sending.
  const held = await isEnded(path);
  // A run that was told once says so, and is believed even if the chat server is now away.
  const told = params.get("ended") === "1";
  let ended = !!held;
  // The chat server is away, so the End saved in the database speaks for it. No End saved means start.
  if (held === null && !told) {
    try {
      ended = await within(endRemembered(path), Date.now() + STORE_MS);
    } catch (e) {
      logRelayError(`relay ${path}`, e);
      return notReady();
    }
  }
  if (ended || told) {
    // The camera is still sending, so the saved End is kept fresh.
    if (ended) after(() => rememberEnd(path).catch((e) => logRelayError("remember end", e)));
    else if (held === null) after(() => renewEnd(path).catch((e) => logRelayError("renew end", e)));
    // What End could not close is tried again. Not on the relay's word alone: a new live may be allowed.
    if (ended) after(() => closeHeld(path));
    return reply(await endedBody(path, params));
  }
  let body: string;
  try {
    body = await relayBody(path, params, preparing);
  } catch (e) {
    logRelayError(`relay ${path}`, e);
    after(() => finish(path, preparing).catch((err) => logRelayError("finish relay poll", err)));
    finishLater(path, preparing);
    return notBuilt(path, params, preparing);
  }
  finishLater(path, preparing);
  // Not asked of a server that did not answer the first time: the script gives up after 10 seconds.
  if (held !== null) {
    try {
      if (await closeIfEnded(path)) return reply(await endedBody(path, params));
    } catch (e) {
      logRelayError(`relay ${path}`, e);
      return notBuilt(path, params, preparing);
    }
  }
  // An older relay sends no check, and nothing is written for it.
  if (params.has("chk")) after(() => saveSignal(path, parseSignal(params), parseGap(params)).catch((e) => logRelayError("save signal", e)));
  const { line } = preparing.seen;
  if (line !== undefined) after(() => keepInstagramLine(path, line).catch((e) => logRelayError("keep instagram line", e)));
  after(() => finish(path, preparing).catch((e) => logRelayError("finish relay poll", e)));
  if (held === false) after(() => outliveEnd(path, asked).catch((e) => logRelayError("outlive end", e)));
  if (path === "live") {
    after(() => goLive().catch((e) => logRelayError("go live", e)));
  } else {
    after(() => rehearseChat().catch((e) => logRelayError("rehearsal chat", e)));
  }
  return reply(body);
}
