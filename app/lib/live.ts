import type { LiveStatusValue } from "./live-status";
import { chorusRead } from "./chorus";

export type StreamPath = "live" | "rehearsal";

export function isStreamPath(value: string): value is StreamPath {
  return value === "live" || value === "rehearsal";
}

export const ADLIB_URL = process.env.NEXT_PUBLIC_ADLIB_URL || "http://localhost:8787";
const OFFLINE: LiveStatusValue = { live: false, since: null, endedAt: null };

/**
 * `held`: ended from the admin page while the camera may still be sending. `source`: it has not left.
 * `goneMs` and `polledMs`: how long since it left, and since the relay last asked.
 */
export type RoomStatus = LiveStatusValue & {
  held?: boolean;
  source?: boolean;
  goneMs?: number | null;
  polledMs?: number | null;
  /** The camera came back to a live that had ended. */
  returned?: boolean;
  /** The chat server did not answer, so nothing here is known. */
  unreachable?: boolean;
  notes?: Record<string, string>;
};

export async function getStreamStatus(path: StreamPath = "live"): Promise<RoomStatus> {
  const res = await fetch(`${ADLIB_URL}/adlib/health?room=${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(2000),
  }).catch(() => null);
  if (!res?.ok) return { ...OFFLINE, unreachable: true };
  const data = await res.json().catch(() => null);
  if (!data) return { ...OFFLINE, unreachable: true };
  return {
    live: !!data.live,
    since: typeof data.since === "number" ? data.since : null,
    endedAt: typeof data.ended_at === "number" ? data.ended_at : null,
    held: !!data.held,
    source: !!data.source,
    goneMs: typeof data.gone_ms === "number" ? data.gone_ms : null,
    // Null: never asked. Undefined: a chat server too old to say.
    polledMs: typeof data.polled_ms === "number" || data.polled_ms === null ? data.polled_ms : undefined,
    returned: !!data.returned,
    notes: data.notes ?? {},
  };
}

/** What visitors may see: the rest of the status is for the admin page. */
export async function getPublicStatus(path: StreamPath): Promise<Pick<RoomStatus, keyof LiveStatusValue | "unreachable">> {
  const { live, since, endedAt, unreachable } = await getStreamStatus(path);
  return { live, since, endedAt, unreachable };
}

export async function getNextStream(): Promise<string | null> {
  const res = await chorusRead("schedule", 60, {
    signal: AbortSignal.timeout(2000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const data = await res.json();
  const next = typeof data.nextStream === "string" ? data.nextStream : null;
  return next && new Date(next).getTime() > Date.now() ? next : null;
}
