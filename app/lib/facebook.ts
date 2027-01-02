import { createHash } from "crypto";
import { PLATFORM_TIMEOUT_MS, type ChatMessage } from "./live-chat";

const GRAPH = "https://graph.facebook.com";
// LIVE_STOPPED still takes video on the same address for a few minutes.
const OPEN_STATUSES = ["UNPUBLISHED", "LIVE", "LIVE_STOPPED", "SCHEDULED_UNPUBLISHED", "SCHEDULED_LIVE"];

export type FacebookPrivacy = "EVERYONE" | "SELF";

async function graph<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GRAPH}/${path}`, { signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS), ...init });
  const body = await res.json();
  if (body.error) throw Object.assign(new Error(body.error.message), { code: body.error.code, status: res.status });
  return body as T;
}

function form(fields: Record<string, string>) {
  return { method: "POST", body: new URLSearchParams(fields) };
}

type Comment = {
  id: string;
  message?: string;
  created_time?: string;
  from?: { id?: string; name?: string };
};

const COMMENT_FIELDS = "id,message,created_time,from{id,name}";

// Read and pushed comments share this, so the chat server sees one id and drops the double.
function toMessage(comment: Comment): ChatMessage {
  return {
    id: comment.id,
    ts: comment.created_time ? Date.parse(comment.created_time) : Date.now(),
    // Meta may withhold `from`: each such comment then gets its own stand-in author.
    author:
      comment.from?.id ?? `anon-${createHash("sha256").update(comment.id).digest("hex").slice(0, 16)}`,
    name: comment.from?.name ?? "Facebook viewer",
    text: comment.message ?? "",
  };
}

type MetaError = { message?: string; code?: number };

function streamError(token: string, error: MetaError | undefined, status?: number) {
  const message = (error?.message ?? `comment stream ${status ?? "error"}`).split(token).join("[token]");
  return Object.assign(new Error(message), { code: error?.code, status });
}

/** One server-sent event's data, as comments. A broken one is skipped. */
function parseEvent(token: string, name: string, data: string): ChatMessage[] {
  let body;
  try {
    body = JSON.parse(data);
  } catch {
    if (name === "error") throw streamError(token, undefined);
    return [];
  }
  if (name === "error" || body?.error) throw streamError(token, body?.error ?? body);
  return (Array.isArray(body) ? body : [body])
    .filter((comment) => typeof comment?.id === "string")
    .map(toMessage);
}

/**
 * Meta's push stream of a live video's comments. Resolves once Meta accepts it, then yields
 * once per network read, empty for a ping.
 */
export async function openLiveComments(
  token: string,
  videoId: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<ChatMessage[]>> {
  const params = new URLSearchParams({
    access_token: token,
    comment_rate: "ten_per_second",
    fields: COMMENT_FIELDS,
  });
  const res = await fetch(`https://streaming-graph.facebook.com/${videoId}/live_comments?${params}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw streamError(token, body?.error, res.status);
  }
  return readEvents(token, res.body);
}

async function* readEvents(token: string, body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  let name = "";
  let data: string[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
      rest = lines.pop()!;
      const messages: ChatMessage[] = [];
      let failure: unknown;
      for (const line of lines.map((l) => l.replace(/\r$/, ""))) {
        if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
        else if (line.startsWith("event:")) name = line.slice(6).trim();
        else if (line === "") {
          try {
            if (data.length) messages.push(...parseEvent(token, name, data.join("\n")));
          } catch (e) {
            failure = e;
          }
          name = "";
          data = [];
        }
      }
      // Comments read before an error event still count.
      yield messages;
      if (failure) throw failure;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export async function createLiveVideo(
  token: string,
  spec: { title: string; description: string; privacy: FacebookPrivacy },
): Promise<{ id: string; streamUrl: string }> {
  const body = await graph<{ id: string; secure_stream_url: string }>(
    "me/live_videos",
    form({
      access_token: token,
      status: "LIVE_NOW",
      privacy: JSON.stringify({ value: spec.privacy }),
      title: spec.title,
      description: spec.description,
    }),
  );
  return { id: body.id, streamUrl: body.secure_stream_url };
}

/** Null when the video no longer exists. */
export async function getLiveVideoStatus(token: string, id: string, init?: RequestInit): Promise<string | null> {
  try {
    const body = await graph<{ status: string }>(
      `${id}?fields=status&access_token=${encodeURIComponent(token)}`,
      init,
    );
    // No status says nothing: it must not read as a video that is over.
    if (!body.status) throw Object.assign(new Error("Facebook did not give a video status"), { status: 502 });
    return body.status;
  } catch (e) {
    if ((e as { code?: number }).code === 100) return null;
    throw e;
  }
}

// The newest 100 comments, asked for in the same call as the status: Meta counts calls, not fields.
const LIVE_FIELDS = `status,comments.filter(stream).order(reverse_chronological).limit(100){${COMMENT_FIELDS}}`;
type CommentPage = { data?: Comment[]; paging?: { cursors?: { after?: string }; next?: string } };

/** One page, oldest first, and where the page of older ones starts. */
const commentPage = (page: CommentPage | undefined) => ({
  comments: (page?.data ?? []).map(toMessage).reverse(),
  older: (page?.paging?.next && page.paging.cursors?.after) || null,
});

/** The 100 comments before a page already read. */
export async function readOlderComments(token: string, id: string, after: string) {
  const params = new URLSearchParams({
    filter: "stream",
    order: "reverse_chronological",
    limit: "100",
    fields: COMMENT_FIELDS,
    after,
    access_token: token,
  });
  return commentPage(await graph<CommentPage>(`${id}/comments?${params}`));
}

/** Throws when the comments cannot be read. One call, and it says nothing of the video's status. */
export async function checkLiveComments(token: string, id: string) {
  await graph(`${id}/comments?${new URLSearchParams({ limit: "1", access_token: token })}`);
}

// Refusals that may be about the comments alone: a bad field, or a permission.
const isAboutFields = (code = 0) => code === 10 || code === 100 || (code >= 200 && code < 300);

// Passing faults, asked again for the status alone and then not together for a while: Meta's own codes 1
// and 2, or without a code of Meta's a server error, a page that is not JSON and no answer in time.
// A timeout carries a number of its own as its code, so it is told by name.
const isPassing = ({ code, status = 0, name }: { code?: number; status?: number; name?: string }) =>
  name === "TimeoutError" || name === "SyntaxError" || (code === undefined ? status >= 500 : code === 1 || code === 2);
// Kept from the first ask for the second, so a Facebook that is down is told no later than by one ask.
const RETRY_MS = 2000;
// How long only the status is asked, by the passing faults in a row: the next read tries both again
// after one or two, so comments are soon back, and a fault that goes on is asked less.
const PAUSES_MS = [0, 0, 0, 2 * 60_000, 5 * 60_000];
// Each doubled ask costs a call of the 200 an hour, and a fault that comes and goes starts the pauses
// over: this many at hand and one more each so often, so no more than 20 in an hour.
const DOUBLED_AT_HAND = 8;
const DOUBLED_EARNED_MS = 5 * 60_000;
const APART_MS = 5 * 60_000;
// Passing faults and refusals in a row, until when only the status is asked, and the doubled asks still
// to be earned back. Per server instance.
let passingFaults = 0;
let togetherRefused = 0;
let apartUntil = 0;
let doubledUntil = 0;

/** One more call for older comments, out of the same hour's spare. The last 3 are left to a status alone. */
export function spareCall() {
  const spent = Math.max(doubledUntil, Date.now());
  if (spent - Date.now() > (DOUBLED_AT_HAND - 4) * DOUBLED_EARNED_MS) return false;
  doubledUntil = spent + DOUBLED_EARNED_MS;
  return true;
}

/**
 * A video's status and its newest comments, oldest first. Comments are null when they could not be read,
 * and undefined when they were not asked for.
 */
export async function readLiveVideo(
  token: string,
  id: string,
): Promise<{ status: string | null; comments?: ChatMessage[] | null; older?: string | null }> {
  const params = new URLSearchParams({ fields: LIVE_FIELDS, access_token: token });
  // Asking again would double the calls: comments then come from the stream alone.
  const spent = Math.max(doubledUntil, Date.now());
  if (Date.now() < apartUntil || spent - Date.now() > (DOUBLED_AT_HAND - 1) * DOUBLED_EARNED_MS) {
    return { status: await getLiveVideoStatus(token, id) };
  }
  try {
    const body = await graph<{ status?: string; comments?: CommentPage }>(`${id}?${params}`, {
      signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS - RETRY_MS),
    });
    if (!body.status) throw Object.assign(new Error("Facebook did not give a video status"), { status: 502 });
    passingFaults = togetherRefused = 0;
    return { status: body.status, ...commentPage(body.comments) };
  } catch (e) {
    // The status must never be lost to the comments: it is asked for again on its own.
    const { code } = e as { code?: number };
    const passing = isPassing(e as Error);
    if (passing) apartUntil = Date.now() + PAUSES_MS[Math.min(passingFaults++, PAUSES_MS.length - 1)];
    else if (!isAboutFields(code)) throw e;
    doubledUntil = spent + DOUBLED_EARNED_MS;
    const status = await getLiveVideoStatus(token, id, passing ? { signal: AbortSignal.timeout(RETRY_MS) } : undefined);
    if (status !== null && isAboutFields(code) && ++togetherRefused >= 2) apartUntil = Date.now() + APART_MS;
    return { status, comments: null };
  }
}

export function isOpenStatus(status: string | null): boolean {
  return OPEN_STATUSES.includes(status ?? "");
}

// Over only on a word that says so: an odd or new status is not one.
const OVER_STATUSES = ["VOD", "PROCESSING"];

/** Null is a video that is gone. */
export function isOverStatus(status: string | null): boolean {
  return status === null || OVER_STATUSES.includes(status);
}

export async function isLiveVideoOpen(token: string, id: string): Promise<boolean> {
  return isOpenStatus(await getLiveVideoStatus(token, id));
}

export async function endLiveVideo(token: string, id: string) {
  await graph(id, form({ access_token: token, end_live_video: "true" }));
}

export async function updateLiveVideo(
  token: string,
  id: string,
  spec: { title: string; description: string },
) {
  await graph(id, form({ access_token: token, title: spec.title, description: spec.description }));
}

export async function deleteLiveVideo(token: string, id: string) {
  await graph(`${id}?access_token=${encodeURIComponent(token)}`, { method: "DELETE" });
}

export async function exchangeToken(
  shortLived: string,
): Promise<{ token: string; expiresIn: number | null }> {
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: process.env.FB_APP_ID!,
    client_secret: process.env.FB_APP_SECRET!,
    fb_exchange_token: shortLived,
  });
  const body = await graph<{ access_token: string; expires_in?: number }>(
    `oauth/access_token?${params}`,
  );
  return { token: body.access_token, expiresIn: body.expires_in ?? null };
}

export class PageLoginError extends Error {
  constructor() {
    super("That is a Page login. Use a token for your own profile.");
  }
}

/** A Page token would put the live on the Page, so only a person's own login is taken. */
export async function assertUserToken(token: string) {
  const params = new URLSearchParams({
    input_token: token,
    access_token: `${process.env.FB_APP_ID}|${process.env.FB_APP_SECRET}`,
  });
  const { data } = await graph<{ data: { type?: string; is_valid?: boolean } }>(`debug_token?${params}`);
  if (!data.is_valid) throw Object.assign(new Error("Facebook no longer accepts that login"), { code: 190 });
  if (data.type !== "USER") throw new PageLoginError();
}

export async function getUserName(token: string): Promise<string> {
  const body = await graph<{ name: string }>(
    `me?fields=name&access_token=${encodeURIComponent(token)}`,
  );
  return body.name;
}
