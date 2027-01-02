import { ADLIB_URL, type StreamPath } from "./live";
import type { Channel } from "./live-network";
import { supabaseAdmin } from "../../lib/supabase-admin";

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

/** Notes that are a platform's answer: on air, and (with null) not on air. */
export const ON_MARK = "on:";
// The platform ended a live that was on air and another was made: said until that one is on air.
export const AGAIN_MARK = "again:";

/** Kept in the database too: an answer the chat server missed is not lost. Before 026, nothing is. */
async function keepAnswers(path: StreamPath, notes: ChannelNotes) {
  const entries = Object.entries(notes);
  const on = entries.flatMap(([channel, note]) =>
    note?.startsWith(ON_MARK) ? [{ path, channel, on_at: Number(note.slice(ON_MARK.length)) }] : [],
  );
  const off = entries.flatMap(([channel, note]) =>
    note === null || note?.startsWith(AGAIN_MARK) ? [{ path, channel, off_at: Date.now() }] : [],
  );
  await Promise.all(
    [on, off].map((rows) => rows.length && supabaseAdmin.from("live_channel_marks").upsert(rows, { onConflict: "path,channel" })),
  );
}

export async function noteChannels(path: StreamPath, notes: ChannelNotes) {
  const [, told] = await Promise.allSettled([keepAnswers(path, notes), postHold(path, { notes }, 2000)]);
  if (told.status === "rejected") throw told.reason;
}

const reading = new Map<string, { failing: boolean; told: number }>();
const TELL_AGAIN_MS = 30_000;

/**
 * Saves whether a platform's comments were just read, for the admin page. Saved in the database:
 * the chat server takes notes under channel names only. Costs no platform call.
 */
export async function noteReader(path: StreamPath, channel: Channel, failing: boolean) {
  const key = `${path}:${channel}`;
  const last = reading.get(key);
  if (last?.failing === failing && Date.now() - last.told < TELL_AGAIN_MS) return;
  reading.set(key, { failing, told: Date.now() });
  const { error } = await supabaseAdmin
    .from("live_comment_reads")
    .upsert({ path, channel, failing, read_at: new Date().toISOString() }, { onConflict: "path,channel" });
  if (error) reading.delete(key);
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
