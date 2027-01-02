import { CHANNEL_LABELS, type Channel } from "../../lib/live-network";
import type { PageState } from "./types";

const PATHS = ["live", "rehearsal"] as const;
type Path = (typeof PATHS)[number];

// Longer than one missed read, which the next one clears.
const GRACE_MS = 20_000;
// A stop that healed by itself is told this long.
const DROPOUT_SHOWN_S = 60;
const DROPOUT_SLACK_MS = 5_000;
// The relay asks every 15 seconds, so a first report can take two asks.
export const STARTING_MS = 45_000;
// A live the site makes on Instagram needs longer: measured, about 67 s after the camera, and 85 s after
// a restart where its video came late.
export const INSTAGRAM_STARTING_MS = 120_000;
// A dropped sender is being restarted: it sounds only if this many relay reports show it down.
// Two are not enough: a restarted sender still reports "retrying" for its first 10 seconds.
const DOWN_REPORTS = 3;
// A camera that keeps dropping can end every run before the relay says more, or anything. Camera time
// with no report of a sender healthy adds up across drops; a healthy one reports well within this.
const UNHEALTHY_MS = 20_000;
// Dropping this often is said even when each drop heals; said again only after this long without one.
const FLAP_DROPS = 3;
const FLAP_MS = 5 * 60_000;
// Its platform did not answer: viewers most likely still have video.
const UNCHECKED_HUSH_MS = 90_000;
// Just after a camera starts, a sender may still be on the last live's address.
const RESTART_QUIET_MS = 35_000;
// Said at once, sounded only after a second relay ask goes missing: one lost ask ends sooner.
const SILENT_HUSH_MS = 15_000;
// Twitch is asked again by each read while late, so two reads settle it.
const TWITCH_LATE_MS = 12_000;
// The relay's checker: a sound or picture fault that has lasted this many seconds is real.
const SIGNAL_S = 8;
// A choppy picture is said at SIGNAL_S and sounded only once it has lasted this many seconds.
const SLOW_RING_S = 30;

/** `after`: nothing is said of it before then. `hush`, `quiet`: said, not sounded. */
export type Problem = { key: string; text: string; grace: number; after?: number; hush?: number; quiet?: boolean };

export type Memory = {
  /** The camera has been sending on this path, and nobody has ended it. */
  watching: Record<Path, boolean>;
  stopped: Record<Path, boolean>;
  /** When the last camera seen here came on, kept across a reload. */
  seen: Partial<Record<Path, number>>;
  /** An End closed the show, and no camera has been seen since. */
  shut: Partial<Record<Path, boolean>>;
  /** A rehearsal left behind for the live: not spoken of again until it sends again. */
  left: boolean;
  /** Whether the camera was sending at the last look, and when it was seen to start. */
  sending: Partial<Record<Path, boolean>>;
  began: Partial<Record<Path, number>>;
  since: Map<string, number>;
  acked: Set<string>;
  /** Channels whose sender is down now, and the relay reports seen saying so. */
  down: Map<string, { reported?: number; reports: number; counted?: boolean; carried?: boolean }>;
  drops: Map<string, number[]>;
  /** Camera time on each channel since its sender was last reported healthy. */
  unhealthy: Map<string, { ms: number; at: number; carried?: boolean }>;
  /** Channels that keep dropping, by the latest drop. */
  flapping: Map<string, number>;
  /** "live:sound", "live:picture": said to be on purpose, and quiet until it comes back. */
  purpose: Set<string>;
  /** When a warning was last on screen, so one fault is never told twice. */
  warned: Record<Path, number>;
};

export const freshMemory = (): Memory => ({
  watching: { live: false, rehearsal: false },
  stopped: { live: false, rehearsal: false },
  seen: {},
  shut: {},
  left: false,
  sending: {},
  began: {},
  since: new Map(),
  acked: new Set(),
  down: new Map(),
  drops: new Map(),
  unhealthy: new Map(),
  flapping: new Map(),
  purpose: new Set(),
  warned: { live: 0, rehearsal: 0 },
});

function forget(memory: Memory, path: Path, maps: Map<string, unknown>[]) {
  for (const map of maps) for (const key of map.keys()) if (key.startsWith(`${path}:`)) map.delete(key);
}

/** Counts the relay reports of one drop, and the drops that make a channel one that keeps dropping. */
function dropped(memory: Memory, id: string, reported: number | undefined, settled: boolean, now: number) {
  const drop = memory.down.get(id) ?? { reported, reports: 1 };
  if (reported !== drop.reported) {
    drop.reported = reported;
    drop.reports += 1;
  }
  memory.down.set(id, drop);
  // Just after a camera starts, a sender still on the last address is not a drop.
  if (settled && !drop.counted) {
    drop.counted = true;
    const times = [...(memory.drops.get(id) ?? []).filter((at) => now - at < FLAP_MS), now];
    memory.drops.set(id, times);
    if (times.length >= FLAP_DROPS || memory.flapping.has(id)) memory.flapping.set(id, now);
  }
  return drop;
}

/** The quiet line under the comments: what is worth knowing and not worth a ring. */
export function signalNote(
  status: PageState["status"]["live"],
  path: Path,
  purpose: ReadonlySet<string>,
  warnedAt = 0,
  now = Date.now(),
): string {
  if (!status.receiving || status.unreachable || status.silent) return "";
  const { signal, gap: stop } = status;
  // A warning on screen since the stop began has already told it.
  const dropout =
    stop && stop.ago < DROPOUT_SHOWN_S && warnedAt < now - (stop.gap + stop.ago) * 1000 - DROPOUT_SLACK_MS
      ? `Internet dropped for ${stop.gap} seconds`
      : "";
  // Unchecked is never called fine, with a stop to tell or without.
  if (!signal) return [dropout, "Sound and picture not checked"].filter(Boolean).join(". ");
  const notes: string[] = [];
  if (purpose.has(`${path}:sound`)) notes.push("No sound, on purpose");
  else if (signal.one >= SIGNAL_S) notes.push("Sound on one side only. Check the mic");
  else if (signal.faint >= SIGNAL_S && signal.quiet < SIGNAL_S) notes.push("Very faint sound. Check the mic");
  if (purpose.has(`${path}:picture`)) notes.push("Picture off, on purpose");
  if (dropout) notes.push(`${dropout}. Everything is back.`);
  return notes.join(". ");
}

/** What is wrong right now. `offline`: this page cannot reach the site. */
function problemsNow(state: PageState, offline: boolean, memory: Memory, now: number): Problem[] {
  const found: Problem[] = [];
  for (const [id, last] of memory.flapping) if (now - last >= FLAP_MS) memory.flapping.delete(id);
  for (const path of PATHS) {
    const status = state.status[path];
    const kind = path === "live" ? "public" : "practice";
    const suffix = path === "live" ? "" : " (rehearsal)";
    const add = (key: string, text: string, grace = GRACE_MS, after?: number) =>
      found.push({ key: `${path}:${key}`, text: `${text}${suffix}`, grace, after });
    const late = (channel: Channel) =>
      add(`${channel}:late`, `${CHANNEL_LABELS[channel]} has not confirmed it is on air`, channel === "twitch" ? TWITCH_LATE_MS : GRACE_MS);
    if (offline || status.unreachable) {
      if (!memory.watching[path]) continue;
      add("unknown", "Can't check the stream");
      if (offline || status.savedEnd) continue;
      // The chat server is away, and the site still has each channel's own evidence: down is still said.
      for (const channel of state.network[kind]) {
        if (!channel.enabled) continue;
        const id = `${path}:${channel.channel}`;
        if (Object.values(channel.relay ?? {}).includes("retrying")) {
          const drop = dropped(memory, id, channel.reported, true, now);
          add(`${channel.channel}:off`, `${CHANNEL_LABELS[channel.channel]} is off air`, 0);
          found[found.length - 1].quiet = drop.reports < DOWN_REPORTS;
        } else {
          if (channel.relay) memory.down.delete(id);
          if (channel.confirm === "late") late(channel.channel);
        }
      }
      continue;
    }
    if (memory.sending[path] === false && status.receiving) {
      memory.began[path] = now;
      // A drop outlives a camera restart: only a report of the sender healthy ends it.
      for (const [id, drop] of memory.down) if (id.startsWith(`${path}:`)) drop.carried = true;
      // Time the camera was off counts for nothing.
      for (const [id, sick] of memory.unhealthy) {
        if (id.startsWith(`${path}:`)) Object.assign(sick, { at: now, carried: true });
      }
    }
    memory.sending[path] = status.receiving;
    if (status.receiving && !status.held) {
      memory.seen[path] = status.since ?? now;
      memory.shut[path] = false;
    }
    // End, held or saved, from any device. One saved before the camera seen here ended an earlier show.
    if (status.held || (status.ended ?? -1) >= (memory.seen[path] ?? 0)) memory.shut[path] = true;
    if (memory.shut[path]) {
      forget(memory, path, [memory.down, memory.drops, memory.unhealthy, memory.flapping]);
      memory.watching[path] = false;
      memory.stopped[path] = false;
      memory.purpose.delete(`${path}:sound`);
      memory.purpose.delete(`${path}:picture`);
      continue;
    }
    // Gone for good, not a reconnect: the next run is asked about afresh.
    if (!status.receiving && !status.dropped) {
      memory.purpose.delete(`${path}:sound`);
      memory.purpose.delete(`${path}:picture`);
    }
    if (path === "rehearsal") {
      if (status.receiving) memory.left = false;
      else if (state.status.live.receiving && (memory.stopped.rehearsal || status.dropped)) memory.left = true;
      if (memory.left) {
        memory.watching.rehearsal = false;
        memory.stopped.rehearsal = false;
        continue;
      }
    }
    if (status.receiving) {
      memory.watching[path] = true;
      memory.stopped[path] = false;
    } else {
      if (status.dropped) memory.stopped[path] = true;
      // Kept after the server stops mentioning it: nothing has recovered.
      if (memory.stopped[path]) add("camera", "Camera stopped");
      else memory.watching[path] = false;
      continue;
    }
    if (status.silent) {
      add("server", "Can't hear from the server. Channels may still be on air", 0);
      found[found.length - 1].hush = SILENT_HUSH_MS;
      continue;
    }
    const signal = status.signal;
    if (signal) {
      // Back again: the next time is a fault until said otherwise.
      if (!signal.quiet) memory.purpose.delete(`${path}:sound`);
      if (!signal.black && !signal.still) memory.purpose.delete(`${path}:picture`);
      const wrong = (key: string, text: string) => {
        if (!memory.purpose.has(`${path}:${key.split(":")[0]}`)) add(key, text, 0);
      };
      if (signal.quiet >= SIGNAL_S) wrong("sound:quiet", "No sound is going out");
      if (signal.black >= SIGNAL_S) wrong("picture:black", "The picture is black");
      else if (signal.still >= SIGNAL_S) wrong("picture:still", "The picture is frozen");
      const slow = signal.slow ?? 0;
      if (slow >= SIGNAL_S) {
        add("upload:slow", "Weak upload. The picture is choppy", 0);
        found[found.length - 1].quiet = slow < SLOW_RING_S;
      }
    }
    for (const channel of state.network[kind]) {
      if (!channel.enabled) continue;
      const name = CHANNEL_LABELS[channel.channel];
      // Switched on with nothing to send with: an expired login, a removed key.
      if (!channel.ready) {
        add(`${channel.channel}:setup`, `${name} cannot send`);
        continue;
      }
      const reports = Object.values(channel.relay ?? {});
      const id = `${path}:${channel.channel}`;
      const down = reports.includes("retrying");
      const began = memory.began[path];
      const quietUntil = began ? began + RESTART_QUIET_MS : 0;
      // A missing report is not a recovery. One still being made has nothing to report yet.
      const waiting = !!channel.making && !channel.note;
      const healthy = !down && (reports.length > 0 || waiting);
      if (healthy) {
        memory.down.delete(id);
        memory.unhealthy.delete(id);
      }
      const sick = healthy ? undefined : (memory.unhealthy.get(id) ?? { ms: 0, at: now });
      if (sick) {
        // Capped: a page asleep saw nothing.
        sick.ms += Math.min(now - sick.at, 5_000);
        sick.at = now;
        memory.unhealthy.set(id, sick);
      }
      // Only across a camera drop: a steady camera gets its reports, and the waits above and below.
      const overdue = !!sick?.carried && sick.ms >= UNHEALTHY_MS;
      const drop = down ? dropped(memory, id, channel.reported, now >= quietUntil, now) : memory.down.get(id);
      if (memory.flapping.has(id)) add(`${channel.channel}:flap`, `${name} keeps dropping`, 0);
      // Said by the platform: nothing to wait for.
      // Gave up on Instagram: as dark as one it ended, and offered a button the same way.
      if (channel.over || channel.retry) add(`${channel.channel}:off`, channel.over ? `${name} is off air` : `${name} has no live`, 0);
      else if (channel.urgent) add(`${channel.channel}:ended`, `Check ${name}`, 0);
      else if (drop) {
        add(`${channel.channel}:off`, `${name} is off air`, 0, drop.carried ? 0 : quietUntil);
        found[found.length - 1].quiet = drop.reports < DOWN_REPORTS && !overdue;
      } else if (channel.unchecked && reports.length) {
        add(`${channel.channel}:check`, `Can't check ${name}`, 0);
        found[found.length - 1].hush = UNCHECKED_HUSH_MS;
      } else if (channel.note) add(`${channel.channel}:note`, `Check ${name}`);
      else if (channel.confirm === "late") late(channel.channel);
      else if (!waiting && (!reports.length || (channel.auto && !channel.started))) {
        // Unreported across camera drops: it may be sending in short runs, so only "can't check" is true.
        const unseen = !reports.length && overdue;
        const text = unseen ? `Can't check ${name}` : `${name} has not started`;
        const limit = channel.auto && !channel.started ? INSTAGRAM_STARTING_MS : STARTING_MS;
        add(`${channel.channel}:start`, text, unseen ? 0 : limit);
      }
    }
  }
  return found;
}

/**
 * Wrong for longer than its grace: what the on air screen shows.
 * `back`: the first look after the page was away, when what is wrong is not waited on.
 */
export function sustained(state: PageState, offline: boolean, memory: Memory, now: number, back = false): Problem[] {
  const found = problemsNow(state, offline, memory, now);
  const keys = new Set(found.map((p) => p.key));
  // While the site cannot be read, what was wrong before is not known to be fixed.
  // Kept through a camera reconnect too: one that keeps dropping is answered once.
  const unchecked = (key: string) => {
    const [path, subject] = key.split(":") as [Path, string];
    const status = state.status[path];
    return ["sound", "picture", "upload"].includes(subject) && status.receiving && !status.signal;
  };
  const blind = (key: string) =>
    ["unknown", "server"].some((what) => keys.has(`${key.split(":")[0]}:${what}`)) ||
    unchecked(key) ||
    (key.endsWith(":flap") && memory.flapping.has(key.slice(0, -":flap".length)));
  for (const key of memory.since.keys()) if (!keys.has(key) && !blind(key)) memory.since.delete(key);
  for (const key of memory.acked) if (!keys.has(key) && !blind(key)) memory.acked.delete(key);
  const shown = found.filter((p) => {
    if (back) {
      const [path, , type] = p.key.split(":");
      // A channel yet to start counts from when the camera came on.
      const from = type === "start" ? (state.status[path as Path].since ?? now) : now - Math.max(p.grace, p.hush ?? 0);
      memory.since.set(p.key, Math.min(from, memory.since.get(p.key) ?? now));
    }
    if (!memory.since.has(p.key)) memory.since.set(p.key, now);
    return now - memory.since.get(p.key)! >= p.grace && now >= (p.after ?? 0);
  });
  for (const p of shown) memory.warned[p.key.split(":")[0] as Path] = now;
  return shown;
}

/** What to sound for: not yet answered with "Got it". */
export function unanswered(found: Problem[], memory: Memory, now: number): Problem[] {
  return found.filter((p) => !p.quiet && !memory.acked.has(p.key) && now - memory.since.get(p.key)! >= (p.hush ?? 0));
}
