import { ADLIB_URL, type StreamPath } from "./live";
import type { Channel } from "./live-network";

export type ChatMessage = { id: string; ts: number; author: string; name: string; text: string };

export const CHAT_TIMEOUT_MS = 8000;
/** One call to a platform on the relay's path. A hung one is given up, not waited for. */
export const PLATFORM_TIMEOUT_MS = 8000;

async function postHold(path: StreamPath, body: object, timeoutMs: number): Promise<{ held?: boolean }> {
  const res = await fetch(`${ADLIB_URL}/adlib/hold?room=${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.ADLIB_HOOK_SECRET}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`adlib hold ${res.status}`);
  return res.json();
}

/**
 * With `end`, ends the live on the chat server and holds it while the camera keeps sending.
 * Without, reports that the camera is sending. Both answer whether the live is held.
 */
export async function holdRoom(path: StreamPath, end: boolean): Promise<boolean> {
  return !!(await postHold(path, { end }, end ? 5000 : 2000)).held;
}

/** Lets the next stream start. False while the camera of the ended one is still sending. */
export async function liftHold(path: StreamPath): Promise<boolean> {
  return !(await postHold(path, { lift: true }, 5000)).held;
}

/** Why a channel is failing, or null once it works again. The admin page reads these back. */
export type ChannelNotes = Partial<Record<Channel, string | null>>;

export async function noteChannels(path: StreamPath, notes: ChannelNotes) {
  await postHold(path, { notes }, 2000);
}

/** The chat server dedupes by source and id, so sending a message again is safe. */
export async function ingest(path: StreamPath, source: Channel, messages: ChatMessage[]): Promise<number> {
  if (messages.length === 0) return 0;
  const res = await fetch(`${ADLIB_URL}/adlib/ingest?room=${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.ADLIB_HOOK_SECRET}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ source, messages }),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`adlib ingest ${res.status}`);
  const body = await res.json();
  return body.inserted ?? 0;
}
