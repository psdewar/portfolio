import { test, expect } from "@playwright/test";

// Server code only, no browser and no network: the database, chat server and Facebook are all answered here.
const asked: { method: string; url: URL; body: string }[] = [];
let streamError = 2;
let commentsError = 0;
// What the row holds of the last failure. Undefined is a database before 026.
let failedAt: string | null | undefined = null;
const HELD = "2027-01-01T00:01:05.000Z";
// Set by a test to answer Facebook's reads itself.
let video: ((url: URL, signal?: AbortSignal | null) => [unknown, number] | Promise<Response>) | null = null;
// The two streams as the chat server and the saved Ends have them, for a read of the whole page.
// One show, for where its comments go: what the chat server says now, and what has reached the chat.
let show: { status: object; stopped: string | null; posted: string[]; setUp: string; comments: object[] } | null = null;
let rooms: { health: Record<string, object>; settings: object } | null = null;

// The chat server away, with what the database holds of an End. "error": it cannot be read.
let away: { until: string | null } | { until: "error" } | null = null;

// Set by a test to answer some requests first.
type Own = [unknown, number?] | null;
let first: ((url: URL, init?: RequestInit) => Own | Promise<Own>) | null = null;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "fake";
  // after() needs a request and server-only refuses to load here: both are stood in for.
  for (const [name, exports] of [["next/server", { after: (run: () => unknown) => void run(), NextResponse: Response }], ["server-only", {}]] as const) {
    const id = require.resolve(name);
    require.cache[id] = { id, filename: id, loaded: true, exports } as never;
  }
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    asked.push({ method: init?.method ?? "GET", url, body: String(init?.body ?? "") });
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    const own = await first?.(url, init);
    if (own) return json(...own);
    if (away) {
      if (url.pathname === "/adlib/health") return json({}, 503);
      if (url.pathname.endsWith("/livestream_settings")) {
        if (away.until === "error") return json({ message: "down" }, 500);
        if (init?.method === "PATCH") away.until = Object.values(JSON.parse(String(init.body)))[0] as string | null;
        return json({ live_ended_until: away.until });
      }
      if (url.pathname.endsWith("/facebook_account")) return json([{ access_token: "t", user_name: "n", expires_at: null }]);
      if (url.pathname.endsWith("/facebook_live_videos")) return json([{ kind: "public", live_video_id: "1" }]);
      if (url.hostname === "graph.facebook.com") return json({ status: "LIVE", success: true });
      return json([]);
    }
    if (url.hostname === "streaming-graph.facebook.com" && !show) return json({ error: { message: "try later", code: streamError } }, 500);
    if (show) {
      if (url.pathname === "/adlib/health") return json(show.status);
      if (url.pathname === "/adlib/ingest") {
        // The chat server keeps one of each id.
        for (const m of JSON.parse(String(init?.body)).messages) if (!show.posted.includes(m.id)) show.posted.push(m.id);
        return json({ inserted: 0 });
      }
      if (url.pathname.endsWith("/livestream_settings")) return json({ live_sender_stopped_at: null, live_ended_until: show.stopped });
      if (url.hostname === "streaming-graph.facebook.com") {
        const events = show.comments.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("");
        return new Response(events, { headers: { "content-type": "text/event-stream" } });
      }
      if (url.pathname.endsWith("/facebook_account")) return json([{ access_token: "t", user_name: "n", expires_at: null }]);
      if (url.pathname.endsWith("/facebook_live_videos")) return json([{ kind: "public", live_video_id: "1", comments_next_at: null }]);
      if (url.pathname.endsWith("/live_media")) return json({ data: [{ id: "m1", timestamp: show.setUp }] });
      if (url.pathname.endsWith("/m1/comments")) return json({ data: show.comments });
      if (url.pathname.endsWith("/instagram_live_account")) {
        const row = { access_token: "t", user_id: "u", username: "n", updated_at: at(0), comments_media: "live:m1" };
        return json(init?.method === "PATCH" ? [row] : row.access_token ? [row] : []);
      }
      return json([]);
    }
    if (url.hostname === "graph.facebook.com" && video) {
      const answer = video(url, init?.signal);
      return Array.isArray(answer) ? json(...answer) : answer;
    }
    if (url.hostname === "graph.facebook.com") return commentsError ? json({ error: { message: "no", code: commentsError } }, 400) : json({ data: [] });
    if (rooms && url.pathname === "/adlib/health") return json(rooms.health[url.searchParams.get("room")!]);
    if (rooms) return json(url.pathname.endsWith("/livestream_settings") ? rooms.settings : []);
    if (url.pathname.endsWith("/live_channels")) return json([]);
    if (url.pathname.endsWith("/facebook_account")) return json([{ access_token: "t", user_name: "n", expires_at: null }]);
    if (url.pathname.endsWith("/facebook_live_videos"))
      return json([{ kind: "public", live_video_id: "1", comments_next_at: init?.method === "PATCH" ? HELD : null, stream_failed_at: failedAt }]);
    return json({ live: true, since: Date.now() - 60_000 });
  };
});

const writes = () => asked.filter((a) => a.method === "PATCH" && a.url.pathname.endsWith("/facebook_live_videos")).map((a) => ({ ...a, set: JSON.parse(a.body) }));
const graph = () => asked.filter((a) => a.url.hostname === "graph.facebook.com");
const at = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

async function broken(code: number) {
  streamError = code;
  asked.length = 0;
  const { streamFacebookChat } = require("../app/lib/livestream");
  const wait = await streamFacebookChat("live", new AbortController().signal);
  // The first write claims the stream's turn.
  return { wait, after: writes().slice(1) };
}

/** An early read of a row whose last ordinary read was `read` seconds ago and stream failed `failed` ago. */
async function early({ read = 15, failed = 30, ...more }: Record<string, unknown> & { read?: number; failed?: number } = {}) {
  asked.length = 0;
  const row = { live_video_id: "1", updated_at: at(35 - read), comments_next_at: at(-failed), stream_failed_at: at(-failed), early_read_at: null, early_budget_at: null, refused: 0, ...more };
  const { earlyCommentRead } = require("../app/lib/livestream");
  await earlyCommentRead("t", "live", "public", row);
  return graph().length;
}

test("a broken stream notes when it failed, and nothing else", async () => {
  const before = Date.now();
  const { wait, after } = await broken(2);
  expect(wait).toBe(120);
  expect(after.map((a) => Object.keys(a.set))).toEqual([["stream_failed_at"]]);
  expect(Date.parse(after[0].set.stream_failed_at)).toBeGreaterThanOrEqual(before);
});

test("a retried stream that fails too is read for at the next poll", async () => {
  failedAt = at(-120);
  const { after } = await broken(2);
  failedAt = null;
  expect(Date.now() - Date.parse(after[0].set.stream_failed_at)).toBeGreaterThanOrEqual(3000);
});

test("before 026 nothing is noted, and a limit notes nothing", async () => {
  failedAt = undefined;
  expect((await broken(2)).after).toEqual([]);
  failedAt = null;
  expect((await broken(4)).after.map((a) => Object.keys(a.set))).toEqual([["comments_next_at"]]);
});

test("an early read is one comments read that moves nothing of the live's", async () => {
  for (const code of [0, 100]) {
    commentsError = code;
    expect(await early()).toBe(1);
    expect(graph()[0].url.pathname).toMatch(/\/1\/comments$/);
    expect(writes().map((a) => Object.keys(a.set))).toEqual([["early_read_at", "early_budget_at"]]);
  }
  // Meta's limit ends the early reads of this failure.
  commentsError = 4;
  await early();
  expect(writes().at(-1)?.set).toEqual({ stream_failed_at: null });
  commentsError = 0;
});

test("no early read otherwise", async () => {
  // Too soon after the failure, long after it, and before 026.
  expect(await early({ failed: 1 })).toBe(0);
  expect(await early({ failed: 130 })).toBe(0);
  expect(await early({ stream_failed_at: undefined })).toBe(0);
  // A refusal or a limit being waited out, and a read just made.
  expect(await early({ refused: 1 })).toBe(0);
  expect(await early({ comments_next_at: at(200) })).toBe(0);
  expect(await early({ updated_at: at(100) })).toBe(0);
  expect(await early({ read: 5 })).toBe(0);
  // The hour's early reads are spent.
  expect(await early({ early_budget_at: at(15 * 360) })).toBe(0);
});

const MIN = 60_000;

/** What the page is told of a rehearsal whose camera went `gone` ago, with an End saved until `until` from now. */
async function goneCamera(gone: number, until: number | null) {
  rooms = {
    health: {
      live: { live: true, since: Date.now() - MIN, source: true },
      rehearsal: { live: false, gone_ms: gone, ended_at: Date.now() - gone, held: false },
    },
    settings: {
      title: "t", description: "", privacy: "public", tags: [], twitch_labels: [], thumbnail_path: null,
      rehearsal_ended_until: until === null ? null : at(until / 1000),
    },
  };
  const { getAdminState } = require("../app/lib/livestream");
  const { status } = await getAdminState();
  rooms = null;
  return status.rehearsal;
}

test("an ended stream whose camera stayed away is never one whose camera just left", async () => {
  // End 6 minutes ago, with the camera leaving then: the hold has run out.
  expect((await goneCamera(6 * MIN, 24 * MIN)).dropped).toBe(false);
  // Allowed again 2 minutes ago, after the camera left.
  expect((await goneCamera(3 * MIN, -100 * 365 * 24 * 60 * MIN - 2 * MIN)).dropped).toBe(false);
  // Never ended, and ended long before this camera left, which so came back after the hold.
  expect((await goneCamera(MIN, null)).dropped).toBe(true);
  expect((await goneCamera(MIN, 10 * MIN)).dropped).toBe(true);
});

/** Reads of one video: "both" asks for status and comments together. Answers with what was asked. */
async function videoReads(both: [number, number] | null, status: [number, number] | null = null) {
  const calls: string[] = [];
  video = (url) => {
    const together = url.searchParams.get("fields")!.includes("comments");
    calls.push(together ? "both" : "status");
    const fault = together ? both : status;
    return fault ? [{ error: { message: "no", code: fault[0] } }, fault[1]] : [{ status: "LIVE" }, 200];
  };
  const { readLiveVideo } = require("../app/lib/facebook");
  const read = await readLiveVideo("t", "1").catch((e: { code: number }) => ({ failed: e.code }));
  video = null;
  return { calls, read };
}

/** Runs `work` with the clock in the test's hands. */
let clock = Date.now();
async function clocked(work: (pass: (ms: number) => void) => Promise<void>) {
  const real = Date.now;
  // A day past anything an earlier test left waiting.
  let now = clock + 24 * 60 * MIN;
  Date.now = () => now;
  try {
    await work((ms) => (now += ms));
  } finally {
    Date.now = real;
    clock = now;
  }
}

test("comments failing on their own leave the status read", async () => {
  await clocked(async (pass) => {
    for (const code of [1, 2]) {
      pass(10 * MIN);
      const { calls, read } = await videoReads([code, 500]);
      expect([calls, read]).toEqual([["both", "status"], { status: "LIVE", comments: null }]);
    }
    // Both asked together again once the fault has had time to pass.
    pass(10 * MIN);
    expect((await videoReads(null)).calls).toEqual(["both"]);
    // A limit or a dead login is never asked twice.
    for (const code of [4, 17, 32, 613, 190]) expect((await videoReads([code, 400])).calls).toEqual(["both"]);
    // Facebook down altogether is still a failed read, and a video that is gone is still gone.
    expect((await videoReads([2, 500], [2, 500])).read).toEqual({ failed: 2 });
    pass(10 * MIN);
    expect((await videoReads([2, 500], [100, 400])).read).toEqual({ status: null, comments: null });
    // A refusal that goes on is not held for good.
    for (let i = 0; i < 3; i++) await videoReads([200, 400]);
    pass(10 * MIN);
    expect((await videoReads(null)).calls).toEqual(["both"]);
  });
});

// The relay gets a read every 45 seconds, 80 an hour. A comments call that fails costs one more.
test("an hour of failing comments costs few calls more", async () => {
  await clocked(async (pass) => {
    const hour = async (fails: (second: number) => boolean) => {
      pass(60 * MIN);
      await videoReads(null);
      let more = 0;
      for (let i = 0; i < 80; i++, pass(45_000)) more += (await videoReads(fails(i * 45) ? [2, 500] : null)).calls.length - 1;
      return more;
    };
    // Backing off: four asked twice at once, then one each pause.
    expect(await hour(() => true)).toBeLessThanOrEqual(15);
    // There a minute and gone a minute: bounded, though each read that works starts the pauses over.
    for (const starts of [0, 15, 30, 45]) expect(await hour((s) => (s + starts) % 120 < 60)).toBeLessThanOrEqual(20);
    expect(await hour((s) => s % 90 < 45)).toBeLessThanOrEqual(20);
  });
});

test("after a short failure comments are asked for at the next read, and a long one is paused", async () => {
  await clocked(async (pass) => {
    // Gone for up to 90 seconds, three reads: back at the first read after.
    for (const failures of [1, 2, 3]) {
      pass(60 * MIN);
      await videoReads(null);
      for (let i = 0; i < failures; i++, pass(45_000)) await videoReads([2, 500]);
      expect((await videoReads(null)).calls, `${failures}`).toEqual(["both"]);
    }
    pass(60 * MIN);
    await videoReads(null);
    for (let i = 0; i < 4; i++, pass(45_000)) await videoReads([2, 500]);
    // Paused: the status alone, which says nothing of the comments either way.
    const paused = await videoReads(null);
    expect(paused.calls).toEqual(["status"]);
    asked.length = 0;
    const { saveFacebookComments } = require("../app/lib/livestream");
    await saveFacebookComments("live", (paused.read as { comments?: null }).comments, Date.now(), { token: "t", id: "1", older: null });
    expect(asked.filter((a) => a.url.pathname.endsWith("/live_comment_reads"))).toEqual([]);
    pass(2 * MIN);
    expect((await videoReads(null)).calls).toEqual(["both"]);
  });
});

/** A camera that stopped `drop` ago and is back, or is still away. */
function dropped(drop: number, back: boolean, more: { end?: number; held?: boolean } = {}) {
  const gone = Date.now() - drop;
  const status = back
    ? { live: true, since: Date.now(), ended_at: gone }
    : { live: false, since: null, ended_at: gone, held: !!more.held, gone_ms: drop };
  show = {
    status,
    stopped: more.end === undefined ? null : new Date(gone + more.end + 30 * MIN).toISOString(),
    posted: [],
    setUp: new Date(gone - 10 * MIN).toISOString(),
    comments: [],
  };
  return gone;
}

const DROPS = [20_000, 45_000, 2 * MIN, 4 * MIN, 6 * MIN, 20 * MIN];
const said = (id: string, ts: number) => ({ id, ts, author: "a", name: "n", text: "hello" });

test("a comment pushed during a drop reaches the chat, and one from before it does not", async () => {
  const { deliverComment } = require("../app/lib/livestream");
  const push = (id: string, ts: number) => deliverComment("twitch", said(id, ts), ["live"]);
  for (const drop of DROPS) {
    let gone = dropped(drop, false);
    expect(await push("while down", gone + 5000), `down ${drop}`).toBe("live");
    expect(await push("old", gone - 2 * MIN), `down ${drop}`).toBeNull();
    gone = dropped(drop, true);
    expect(await push("late", gone + 5000), `back ${drop}`).toBe("live");
  }
  // Ended is not dropped, held or allowed again.
  let gone = dropped(MIN, false, { held: true });
  expect(await push("held", gone + 5000)).toBeNull();
  gone = dropped(MIN, false, { end: 3000 });
  expect(await push("allowed", gone + 5000)).toBeNull();
  show = null;
});

/** Which of the comments the Instagram read, the Facebook status read and its stream put in the chat. */
async function read(comments: { id: string; ts: number }[]) {
  const { syncInstagramChat, saveFacebookComments, streamFacebookChat } = require("../app/lib/livestream");
  show!.posted = [];
  show!.comments = comments.map((c) => {
    const when = new Date(c.ts).toISOString();
    return { id: c.id, text: "hello", message: "hello", timestamp: when, created_time: when };
  });
  await syncInstagramChat("live");
  await syncInstagramChat("live");
  const instagram = [...show!.posted];
  show!.posted = [];
  const { since } = show!.status as { since: number };
  const messages = comments.map((c) => said(c.id, c.ts));
  await saveFacebookComments("live", messages, since, { token: "t", id: "1", older: null });
  const status = show!.posted;
  show!.posted = [];
  await streamFacebookChat("live", new AbortController().signal);
  return [instagram, status, show!.posted];
}

test("after a drop, a read brings every comment posted during it, once", async () => {
  for (const drop of DROPS) {
    const gone = dropped(drop, true);
    const during = [said("first", gone + 1000), said("last", gone + drop - 1000)];
    const want = ["first", "last"];
    expect(await read([said("old", gone - 2 * MIN), ...during]), `${drop}`).toEqual([want, want, want]);
  }
  // A second show soon after End, a gap too long to be a drop, and a start nothing is known of.
  for (const gone of [dropped(2 * MIN, true, { end: 3000 }), dropped(31 * MIN, true)]) {
    expect(await read([said("earlier", gone - 1000), said("in gap", gone + 30_000)])).toEqual([[], [], []]);
  }
  // Ended before this show's own drop: that End says nothing of the drop.
  const gone = dropped(2 * MIN, true, { end: -20 * MIN });
  expect((await read([said("first", gone + 1000)]))[1]).toEqual(["first"]);
  show = null;
});

/** What asking about an End closes on Facebook, over a turn of the slow retry. */
async function ask() {
  const { closeLeftovers } = require("../app/lib/livestream");
  const { getStreamStatus } = require("../app/lib/live");
  asked.length = 0;
  await closeLeftovers("live", await getStreamStatus("live"));
  return graph().filter((a) => a.method === "POST" && a.body.includes("end_live_video")).length;
}

test("with the chat server away, asking closes nothing unless an End is in force", async () => {
  const { rememberEnd, forgetEnd, outliveEnd } = require("../app/lib/livestream");
  await clocked(async (pass) => {
    // The one poll in each long gap that a retry with nothing remembered takes.
    pass(120_000 - (Date.now() % 120_000) + 1000);
    away = { until: null };
    expect(await ask(), "never ended").toBe(0);
    away = { until: "error" };
    expect(await ask(), "cannot tell").toBe(0);
    away = { until: at(-60) };
    expect(await ask(), "run out").toBe(0);
    await rememberEnd("live");
    expect(await ask(), "ended").toBe(1);
    await forgetEnd("live");
    expect(await ask(), "allowed again").toBe(0);
    await rememberEnd("live");
    // The new live's first poll, while the chat server still answered.
    await outliveEnd("live", Date.now());
    expect(await ask(), "a new live since").toBe(0);
    away = null;
  });
});

test("an early read that works leaves the warning to the reads that bring comments", async () => {
  asked.length = 0;
  expect(await early()).toBe(1);
  expect(asked.filter((a) => a.url.pathname.endsWith("/live_comment_reads"))).toEqual([]);
});

/** `total` comments, one a second from `start`, as Facebook pages them: 100 at a time, newest first. */
function fbPages(start: number, total: number) {
  const all = Array.from({ length: total }, (_, i) => said(`c${i}`, start + (i + 1) * 1000));
  const page = (end: number) => ({ comments: all.slice(Math.max(0, end - 100), end), older: end > 100 ? String(end - 100) : null });
  first = (url) => {
    const after = url.hostname === "graph.facebook.com" && url.pathname.endsWith("/1/comments") && url.searchParams.get("after");
    if (!after) return null;
    const { comments, older } = page(Number(after));
    const data = [...comments].reverse().map((c) => ({ id: c.id, message: c.text, created_time: new Date(c.ts).toISOString() }));
    return [{ data, paging: { cursors: { after: older }, ...(older && { next: "more" }) } }];
  };
  return page(total);
}

for (const [total, reads] of [[180, 1], [450, 2]]) {
  test(`after a long failure ${total} comments are read back to the last one taken, in ${reads}`, async () => {
    const { saveFacebookComments } = require("../app/lib/livestream");
    await clocked(async (pass) => {
      const since = Date.now() - MIN;
      show = { status: { live: true, since }, stopped: null, posted: [], setUp: "", comments: [] };
      const read = (page: { comments: object[]; older: string | null }) =>
        saveFacebookComments("live", page.comments as never, since, { token: "t", id: "1", older: page.older });
      await read({ comments: [said("before", Date.now())], older: null });
      const start = Date.now();
      pass(15 * MIN);
      const newest = fbPages(start, total);
      for (let i = 0; i < reads; i++, pass(45_000)) await read(newest);
      expect(new Set(show!.posted).size).toBe(total + 1);
      first = null;
      show = null;
    });
  });
}

test("comments the chat server did not take are read again", async () => {
  const { saveFacebookComments } = require("../app/lib/livestream");
  await clocked(async (pass) => {
    const since = Date.now() - MIN;
    show = { status: { live: true, since }, stopped: null, posted: [], setUp: "", comments: [] };
    const read = (page: { comments: object[]; older: string | null }) =>
      saveFacebookComments("live", page.comments as never, since, { token: "t", id: "1", older: page.older });
    await read({ comments: [said("before", Date.now())], older: null });
    const start = Date.now();
    pass(15 * MIN);
    const newest = fbPages(start, 180);
    const pages = first!;
    first = (url, init) => (url.pathname === "/adlib/ingest" ? [{}, 503] : pages(url, init));
    await read(newest);
    first = pages;
    pass(45_000);
    await read(newest);
    expect(new Set(show!.posted).size).toBe(181);
    first = null;
    show = null;
  });
});

test("YouTube chat the chat server did not take is read again from the same place", async () => {
  process.env.GOOGLE_OAUTH_CLIENT_ID ||= "fake";
  process.env.GOOGLE_OAUTH_CLIENT_SECRET ||= "fake";
  const { syncYouTubeChat } = require("../app/lib/livestream");
  const places: (string | null)[] = [];
  let down = false;
  first = (url) => {
    if (url.pathname.endsWith("/youtube_accounts"))
      return [[{ account: "main", refresh_token: "r", current_broadcast_id: "b", live_chat_id: "c", chat_broadcast_id: "b", updated_at: at(-1) }]];
    if (url.hostname === "oauth2.googleapis.com") return [{ access_token: "y", expires_in: 3600 }];
    if (url.pathname.endsWith("/liveChat/messages")) {
      places.push(url.searchParams.get("pageToken"));
      const id = `p${places.length}`;
      return [{ items: [{ id, snippet: { type: "textMessageEvent", publishedAt: at(0), displayMessage: "hi" }, authorDetails: { channelId: "a", displayName: "n" } }], nextPageToken: id }];
    }
    if (url.pathname === "/adlib/health") return [{ live: true, since: Date.now() - MIN }];
    if (url.pathname === "/adlib/ingest") return down ? [{}, 503] : [{ inserted: 1 }];
    return null;
  };
  await syncYouTubeChat("live");
  down = true;
  for (let i = 0; i < 2; i++) await syncYouTubeChat("live").catch(() => {});
  down = false;
  await syncYouTubeChat("live");
  await syncYouTubeChat("live");
  expect(places).toEqual([null, "p1", "p1", "p1", "p4"]);
  first = null;
});

test("a Twitch comment the chat server could not take goes with the next one", async () => {
  process.env.TWITCH_CLIENT_ID ||= "fake";
  process.env.TWITCH_CLIENT_SECRET ||= "fake";
  const { createHmac } = require("node:crypto");
  const secret = createHmac("sha256", process.env.TWITCH_CLIENT_SECRET).update("eventsub-webhook").digest("hex");
  const { POST } = require("../app/api/live/twitch/route");
  const push = (id: string) => {
    const body = JSON.stringify({ subscription: { type: "channel.chat.message" }, event: { message_id: id, chatter_user_id: "1", chatter_user_name: "n", message: { text: "hi" }, broadcaster_user_id: "77" } });
    const stamp = new Date().toISOString();
    const signature = "sha256=" + createHmac("sha256", secret).update(id + stamp + body).digest("hex");
    return POST(new Request("https://site.invalid/api/live/twitch", { method: "POST", body, headers: { "twitch-eventsub-message-id": id, "twitch-eventsub-message-timestamp": stamp, "twitch-eventsub-message-type": "notification", "twitch-eventsub-message-signature": signature } }));
  };
  let down = true;
  const got: string[] = [];
  let tries = 0;
  first = (url, init) => {
    if (url.pathname.endsWith("/twitch_account")) return [[{ user_id: "77" }]];
    if (url.pathname === "/adlib/health") {
      if (down) tries++;
      return down ? [{}, 503] : [{ live: true, since: Date.now() - MIN }];
    }
    if (url.pathname === "/adlib/ingest") {
      got.push(...JSON.parse(String(init?.body)).messages.map((m: { id: string }) => m.id));
      return [{ inserted: 1 }];
    }
    if (url.pathname.endsWith("/live_channels")) return [[]];
    return null;
  };
  await push("missed");
  // Both tries, and the look at whether the chat server is there.
  await new Promise((done) => setTimeout(done, 3000));
  expect(got).toEqual([]);
  down = false;
  await push("next");
  await expect.poll(() => got).toEqual(["next", "missed"]);
  first = null;
});

test("Twitch comments held through a chat server that leaves twice all get in, once each and in order", async () => {
  process.env.TWITCH_CLIENT_ID ||= "fake";
  process.env.TWITCH_CLIENT_SECRET ||= "fake";
  const { createHmac } = require("node:crypto");
  const secret = createHmac("sha256", process.env.TWITCH_CLIENT_SECRET!).update("eventsub-webhook").digest("hex");
  const { POST } = require("../app/api/live/twitch/route");
  const push = (id: string) => {
    const body = JSON.stringify({ subscription: { type: "channel.chat.message" }, event: { message_id: id, chatter_user_id: "1", chatter_user_name: "n", message: { text: "hi" }, broadcaster_user_id: "77" } });
    const stamp = new Date().toISOString();
    const signature = "sha256=" + createHmac("sha256", secret).update(id + stamp + body).digest("hex");
    return POST(new Request("https://site.invalid/api/live/twitch", { method: "POST", body, headers: { "twitch-eventsub-message-id": id, "twitch-eventsub-message-timestamp": stamp, "twitch-eventsub-message-type": "notification", "twitch-eventsub-message-signature": signature } }));
  };
  let down = true;
  let until = Infinity;
  let tries = 0;
  // Like the chat server, a double is dropped.
  const got = new Set<string>();
  first = (url, init) => {
    if (url.pathname.endsWith("/twitch_account")) return [[{ user_id: "77" }]];
    if (url.pathname.endsWith("/live_channels")) return [[]];
    if (url.pathname === "/adlib/health") {
      if (down) tries++;
      return down ? [{}, 503] : [{ live: true, since: Date.now() - MIN }];
    }
    if (url.pathname !== "/adlib/ingest") return null;
    for (const { id } of JSON.parse(String(init?.body)).messages) {
      if (got.size >= until) down = true;
      if (down) return [{}, 503];
      got.add(id);
    }
    return [{ inserted: 1 }];
  };
  const held = Array.from({ length: 30 }, (_, i) => `held${i}`);
  for (const id of held) {
    await push(id);
    await new Promise((done) => setTimeout(done, 5));
  }
  await new Promise((done) => setTimeout(done, 3000));
  down = false;
  until = 10 + 1; // The one that sets the resend off, and ten held.
  await push("back");
  await expect.poll(() => down).toBe(true);
  await new Promise((done) => setTimeout(done, 500));
  down = false;
  until = Infinity;
  // Two resends at once.
  await Promise.all([push("again"), push("and again")]);
  await expect.poll(() => [...got].filter((id) => id.startsWith("held"))).toEqual(held);
  first = null;
});

/** The database's saved End, and one show's camera and chat server around it. */
function endOfShow() {
  const saved: { until: string | null; down: boolean } = { until: null, down: false };
  dropped(0, true);
  show!.status = { live: true, since: Date.now() - 10 * MIN, ended_at: null };
  first = (url, init) => {
    if (url.pathname === "/adlib/hold") return [{ held: true }];
    if (!url.pathname.endsWith("/livestream_settings")) return null;
    if (saved.down) return [{ message: "down" }, 500];
    if (init?.method !== "PATCH") return [{ live_ended_until: saved.until }];
    const set = JSON.parse(String(init.body));
    const meets = url.searchParams.getAll("live_ended_until").every((filter) => {
      const [, test, than] = filter.match(/^(lt|gte)\.(.+)$/)!;
      return saved.until !== null && Date.parse(saved.until) < Date.parse(than) === (test === "lt");
    });
    if ("live_ended_until" in set && meets) saved.until = set.live_ended_until;
    return [[]];
  };
  const status = (more: object) => (show!.status = { live: false, since: null, held: false, ...more });
  return { saved, status };
}

const pushed = (id: string) => require("../app/lib/livestream").deliverComment("twitch", said(id, Date.now()), ["live"]);

async function end() {
  const id = require.resolve("../app/lib/admin-page");
  require.cache[id] = { id, filename: id, loaded: true, exports: { getAdminRole: async () => "owner" } } as never;
  const { POST } = require("../app/api/admin/livestream/end/route");
  await POST(new Request("https://site.invalid/api/admin/livestream/end", { method: "POST", body: JSON.stringify({ kind: "public" }) }));
}

const SEC = 1000;
const ORDERS = [
  { first: "End", wait: 2 * SEC },
  { first: "End", wait: 20 * SEC },
  { first: "End", wait: 4 * MIN },
  { first: "camera off", wait: 10 * SEC },
  { first: "camera off", wait: 10 * MIN },
];

test("nothing posted after End gets in, in the ended chat or the next show, whose own drops keep theirs", async () => {
  const { forgetEnd, outliveEnd } = require("../app/lib/livestream");
  for (const { first: order, wait } of ORDERS)
    for (const next of ["allowed", "after the hold"])
      await clocked(async (pass) => {
        const { status } = endOfShow();
        const label = `${order}, ${wait / SEC} s, ${next}`;
        const endFirst = order === "End";
        const stopped = Date.now();
        if (endFirst) {
          // The chat server stops the live at the End, and holds it while the camera sends.
          await end();
          status({ ended_at: stopped, held: true, source: true });
          pass(wait);
        } else {
          status({ ended_at: stopped });
          pass(wait);
          await end();
        }
        const gap: { id: string; ts: number }[] = [];
        const after = async (id: string, ms: number, held: boolean) => {
          pass(ms);
          status({ ended_at: stopped, held });
          gap.push(said(id, Date.now()));
          expect(await pushed(id), `${label}: ${id}`).toBeNull();
        };
        await after("held", MIN, true);
        await after("hold over", 5 * MIN, false);
        await after("later", 2 * MIN, false);

        pass(MIN);
        if (next === "allowed") await forgetEnd("live");
        pass(MIN);
        show!.status = { live: true, since: Date.now(), ended_at: stopped };
        // The relay's first poll of the new camera.
        await outliveEnd("live", Date.now());
        pass(MIN);
        const now = said("now", Date.now());
        expect(await read([...gap, now]), label).toEqual([["now"], ["now"], ["now"]]);
        for (const drop of [2 * MIN, 12 * MIN]) {
          pass(10 * MIN);
          const gone = Date.now();
          pass(drop);
          show!.status = { live: true, since: Date.now(), ended_at: gone };
          await outliveEnd("live", Date.now());
          const during = [said("first", gone + SEC), said("last", gone + drop - SEC)];
          expect(await read(during), `${label}, drop ${drop / MIN}`).toEqual(Array(3).fill(["first", "last"]));
        }
        first = null;
        show = null;
      });
});

test("with the saved End unreadable, nothing from after an End gets in", async () => {
  await clocked(async (pass) => {
    const { saved, status } = endOfShow();
    const stopped = Date.now();
    await end();
    saved.down = true;
    pass(6 * MIN);
    status({ ended_at: stopped });
    expect(await pushed("unreadable")).toBeNull();
    first = null;
    show = null;
  });
});
