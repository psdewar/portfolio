import { createHash } from "crypto";
import { CHAT_TIMEOUT_MS, PLATFORM_TIMEOUT_MS, type ChatMessage } from "./live-chat";

const GRAPH = "https://graph.facebook.com";
// LIVE_STOPPED still takes video on the same address for a few minutes.
const OPEN_STATUSES = ["UNPUBLISHED", "LIVE", "LIVE_STOPPED", "SCHEDULED_UNPUBLISHED", "SCHEDULED_LIVE"];

export type FacebookPrivacy = "EVERYONE" | "SELF";

async function graph<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GRAPH}/${path}`, { signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS), ...init });
  const body = await res.json();
  if (body.error) throw Object.assign(new Error(body.error.message), { code: body.error.code });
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

/** The newest 100 comments, oldest first. */
export async function listLiveComments(token: string, videoId: string): Promise<ChatMessage[]> {
  const params = new URLSearchParams({
    access_token: token,
    fields: COMMENT_FIELDS,
    filter: "stream",
    order: "reverse_chronological",
    limit: "100",
  });
  const body = await graph<{ data?: Comment[] }>(`${videoId}/comments?${params}`, {
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  });
  return (body.data ?? []).reverse().map(toMessage);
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
export async function getLiveVideoStatus(token: string, id: string): Promise<string | null> {
  try {
    const body = await graph<{ status: string }>(
      `${id}?fields=status&access_token=${encodeURIComponent(token)}`,
    );
    return body.status;
  } catch (e) {
    if ((e as { code?: number }).code === 100) return null;
    throw e;
  }
}

export function isOpenStatus(status: string | null): boolean {
  return OPEN_STATUSES.includes(status ?? "");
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
