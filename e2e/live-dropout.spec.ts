import { test, expect } from "@playwright/test";
import { parseGap, parseSignal } from "../app/lib/live-network";
import { freshMemory, signalNote, sustained } from "../app/admin/livestream/alarmRules";

// A short upload stop the relay measured, sent on its poll as gap and gap_ago.
const FINE = "chk=1&quiet=0&faint=0&one=0&black=0&still=0&slow=0";
const LINE = "Internet dropped for 5 seconds. Everything is back.";
const read = (extra: string) => parseSignal(new URLSearchParams(`${FINE}${extra}`));
type Status = Parameters<typeof signalNote>[0];
const stop = (extra: string) => parseGap(new URLSearchParams(extra.slice(1))) ?? undefined;
const status = (extra: string) => ({ receiving: true, signal: read(extra), gap: stop(extra) }) as Status;
const note = (extra: string, warnedAt = 0) => signalNote(status(extra), "live", new Set(), warnedAt, 1_000_000);

test("the line shows for a minute after the stop", () => {
  expect(note("&gap=5&gap_ago=3")).toBe(LINE);
  expect(note("&gap=5&gap_ago=59")).toBe(LINE);
  expect(note("&gap=5&gap_ago=60")).toBe("");
});

test("missing or malformed fields change nothing", () => {
  for (const extra of ["", "&gap=5", "&gap_ago=3", "&gap=&gap_ago=", "&gap=x&gap_ago=3", "&gap=5.5&gap_ago=3", "&gap=-5&gap_ago=3", "&gap=0&gap_ago=3"]) {
    expect(read(extra), extra).toEqual(read(""));
    expect(stop(extra), extra).toBeUndefined();
    expect(note(extra), extra).toBe("");
  }
});

test("a stop sent with chk=0 is shown and is not a reading", () => {
  const params = new URLSearchParams("chk=0&gap=12&gap_ago=5");
  expect(parseSignal(params)).toBeNull();
  const unchecked = { receiving: true, signal: null, gap: parseGap(params) ?? undefined } as Status;
  expect(signalNote(unchecked, "live", new Set())).toBe("Internet dropped for 12 seconds. Sound and picture not checked");
  expect(signalNote({ ...unchecked, gap: undefined }, "live", new Set())).toBe("Sound and picture not checked");
});

test("a warning that covered the same time silences the line", () => {
  // The stop ran from 1_000_000 - 33 s to 1_000_000 - 3 s.
  expect(note("&gap=30&gap_ago=3", 1_000_000 - 10_000)).toBe("");
  expect(note("&gap=5&gap_ago=3", 1_000_000)).toBe("");
  expect(note("&gap=5&gap_ago=3", 1_000_000 - 60_000)).toContain("5 seconds");
});

test("the rules remember when a warning was on screen", () => {
  const memory = freshMemory();
  const state = { status: { live: { unreachable: true, dropped: true }, rehearsal: {} }, network: { public: [], practice: [] } };
  memory.watching.live = true;
  sustained(state as never, false, memory, 1_000);
  expect(memory.warned.live).toBe(0);
  sustained(state as never, false, memory, 30_000);
  expect(memory.warned).toEqual({ live: 30_000, rehearsal: 0 });
});
