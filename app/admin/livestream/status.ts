import { CHANNEL_LABELS, type Channel, type ChannelState, type Shape } from "../../lib/live-network";
import type { SocialKind } from "../../lib/social-destinations";
import type { PageState } from "./types";

export type Status = { label: string; detail?: string; tone: "ok" | "alert" | "quiet" };

/** What End can say of one channel. "stopped" speaks for our video alone, not for the platform. */
export type Verdict = "checking" | "ended" | "stopped" | "open";
export type Verdicts = Partial<Record<Channel, Verdict>>;
export type EndAnswer = { closed: Channel[]; sentOnly: Channel[]; of?: number | null };

/**
 * The stream the screen must be on, or null when neither is on air. The public one comes first while it
 * receives or its camera just left; the pick speaks only while both receive.
 */
export function screenStream(
  { live, rehearsal }: PageState["status"],
  ending: SocialKind | null,
  picked: SocialKind | null,
): SocialKind | null {
  if (ending) return ending;
  if (live.receiving && rehearsal.receiving) return picked ?? "public";
  if (live.receiving || live.dropped) return "public";
  return rehearsal.receiving || rehearsal.dropped ? "practice" : null;
}

const VERDICT_STATUS: Record<Verdict, Status> = {
  checking: { label: "Checking", tone: "quiet" },
  ended: { label: "Ended", tone: "quiet" },
  stopped: { label: "Our video stopped", tone: "quiet" },
  open: { label: "Not confirmed", detail: "Still checking.", tone: "alert" },
};

export function endVerdicts(
  channels: ChannelState[],
  problems: { channel: Channel }[] | undefined,
  answer: EndAnswer | undefined,
  /** The camera has gone, or its sender cannot come back. */
  senderStopped: boolean,
  /** The relay has said it runs nothing. */
  relayStopped = false,
): Verdicts {
  const verdicts: Verdicts = {};
  for (const c of channels) {
    const sentOnly = !!answer?.sentOnly.includes(c.channel);
    // One that was switched off counts only where its platform can still be asked.
    const counts = c.ready && (c.enabled || (!!answer && !sentOnly));
    if (!counts && !problems?.some((p) => p.channel === c.channel)) continue;
    verdicts[c.channel] = !answer
      ? "checking"
      : answer.closed.includes(c.channel)
        ? "ended"
        : sentOnly && (senderStopped || (relayStopped && !c.relay))
          ? "stopped"
          : "open";
  }
  return verdicts;
}

const PRACTICE = { youtube: "Private", facebook: "Only you", twitch: "Not aired", instagram: "Practice" };
const COUNT_WORDS = ["no", "one", "two", "three", "four"];
const SHAPE_WORDS: Record<Shape, string> = { wide: "Wide", tall: "Tall" };

export function shapesLabel(shapes: Shape[]) {
  if (shapes.length > 1) return "Wide and tall";
  return shapes[0] ? SHAPE_WORDS[shapes[0]] : "";
}

export function channelStatus(
  channel: ChannelState,
  kind: SocialKind,
  receiving: boolean,
  privacy: PageState["settings"]["privacy"],
  ended = false,
  unended = false,
  silent = false,
  unknown = false,
  verdict?: Verdict,
): Status {
  // End could not close it: said until it is known to be closed, whatever the switch says now.
  if (unended) return { label: "Check it", tone: "alert" };
  if (ended && verdict && !unknown && !silent) return VERDICT_STATUS[verdict];
  // Off is only true once the relay no longer reports it, and a silent relay reports nothing.
  if (!channel.enabled) {
    if (unknown) return { label: "Unknown", tone: "quiet" };
    if ((receiving || ended) && silent) return { label: "No answer", tone: "alert" };
    return { label: receiving && channel.relay ? "Stopping" : "Off", tone: "quiet" };
  }
  if (!channel.ready) return { label: "Not set up", tone: "alert" };
  if (unknown) return { label: "Unknown", tone: "quiet" };
  if (ended) return silent ? { label: "No answer", tone: "alert" } : VERDICT_STATUS.checking;
  if (!receiving) {
    if (kind === "practice") return { label: PRACTICE[channel.channel], tone: "quiet" };
    if (channel.channel === "instagram" && !channel.auto) return { label: "You press Go live", tone: "quiet" };
    const label = channel.channel === "youtube" ? privacy[0].toUpperCase() + privacy.slice(1) : "Public";
    return { label, tone: "ok" };
  }
  if (silent) return { label: "No answer", tone: "alert" };
  if (channel.over) return { label: "Off air", detail: "Instagram ended this live.", tone: "alert" };
  if (channel.note) return { label: "Check it", detail: channel.note, tone: "alert" };
  if (channel.making) return { label: "Starting", detail: "Getting Instagram ready", tone: "quiet" };
  const reports = Object.entries(channel.relay ?? {}) as [Shape, string][];
  if (reports.length === 0) return { label: "Starting", tone: "quiet" };
  const retrying = reports.filter(([, state]) => state === "retrying");
  if (retrying.length === reports.length) {
    return { label: "Off air", detail: "Stopped, trying again", tone: "alert" };
  }
  if (retrying.length > 0) {
    const detail = `${SHAPE_WORDS[retrying[0][0]]} stopped, trying again`;
    return { label: "Partly on air", detail, tone: "alert" };
  }
  if (channel.unchecked) return { label: "Can't check", detail: "Still sending. Checking again.", tone: "alert" };
  if (channel.channel === "instagram" && !channel.auto) {
    return { label: "Press Go live", detail: "Getting your video", tone: "alert" };
  }
  if (channel.channel === "instagram" && !channel.started) {
    return { label: "Starting", detail: "Waiting for Instagram", tone: "quiet" };
  }
  if (channel.confirm === "waiting") return { label: "Sending", detail: "Sending, not confirmed yet", tone: "quiet" };
  if (channel.confirm === "late") {
    return { label: "Not confirmed", detail: "Still checking.", tone: "alert" };
  }
  return { label: channel.confirm ? "On air" : "Sending", tone: "ok" };
}

function listNames(names: string[]) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** `problems` is what End could not close, or undefined if it was pressed somewhere else. */
export function endedHeadline(
  problems: { channel: Channel }[] | undefined,
  verdicts: Verdicts,
  held: boolean,
  source: boolean,
  returned = false,
  unheard = false,
  unsaved = false,
): { title: string; line: string } {
  if (unheard) {
    return {
      title: "Server isn't responding",
      line: "Your channels may still be getting video. Stop OBS or the phone app.",
    };
  }
  const all = Object.keys(verdicts) as Channel[];
  const failed = new Set(problems?.map((p) => p.channel));
  const open = all.filter((c) => verdicts[c] === "open" || (failed.has(c) && verdicts[c] !== "ended"));
  const stopped = all.filter((c) => verdicts[c] === "stopped" && !failed.has(c));
  const checking = !all.length || all.some((c) => verdicts[c] === "checking");
  const names = (channels: Channel[]) => listNames(channels.map((c) => CHANNEL_LABELS[c]));
  const title = open.length
    ? `Not confirmed: check ${names(open)}`
    : checking
      ? "Checking that it ended"
      : stopped.length
        ? "Our video stopped"
        : unsaved
          ? "Ended, but not saved"
          : // The camera is back and nobody can see it.
            held && source && returned
            ? "Ended. Nobody can see you."
            : "Ended everywhere";
  const next = !held
    ? "Stream again any time."
    : source
      ? "Stop OBS or the phone app. To go live again, press Allow a new live, which appears here once the camera stops."
      : "Restarting is blocked for 5 minutes.";
  return { title, line: stopped.length ? `${names(stopped)}: our video stopped. ${next}` : next };
}

export function headline(
  channels: ChannelState[],
  kind: SocialKind,
  receiving: boolean,
  privacy: PageState["settings"]["privacy"],
  silent = false,
): { title: string; line: string; alert?: boolean } {
  const active = channels.filter((c) => c.enabled && c.ready);
  // Only when the owner starts it there.
  const instagram = active.find((c) => c.channel === "instagram" && !c.auto);
  const pressInstagram = instagram ? "Instagram waits for you to press Go live." : "";

  if (silent && receiving) {
    return {
      title: "Can't hear from the server",
      line: "Channels may still be on air. Keep going. Checking again by itself.",
    };
  }

  if (!active.length) {
    const off = channels.every((c) => !c.enabled);
    return {
      title: receiving ? "Video is coming in, no channel is on" : off ? "Every channel is off" : "No channel is ready",
      line: off ? "Turn one on below." : "Open one below to set it up.",
    };
  }

  if (!receiving) {
    if (kind === "practice") {
      const onlyYou = active
        .filter((c) => c !== instagram && c.channel !== "twitch")
        .map((c) => CHANNEL_LABELS[c.channel]);
      const line = [
        onlyYou.length ? `Only you on ${listNames(onlyYou)}.` : "",
        active.some((c) => c.channel === "twitch") ? "Twitch won't air it." : "",
        instagram ? "On Instagram, choose Practice." : "",
        "The website link is open to anyone who has it.",
      ];
      return { title: "Not announced", line: line.filter(Boolean).join(" ") };
    }
    const goingPublic = active.filter((c) => c.channel !== "youtube" || privacy === "public").length;
    const first = goingPublic
      ? `Starting goes public on ${goingPublic} ${goingPublic === 1 ? "channel" : "channels"}. Followers may be notified.`
      : "Nothing goes public on its own.";
    const count = COUNT_WORDS[active.length];
    const unready = channels.filter((c) => c.enabled && !c.ready).map((c) => CHANNEL_LABELS[c.channel]);
    const setup = unready.length ? `${listNames(unready)} ${unready.length === 1 ? "needs" : "need"} setup.` : "";
    return {
      title: `Set up for ${count} ${active.length === 1 ? "channel" : "channels"}`,
      line: [first, pressInstagram, setup].filter(Boolean).join(" "),
    };
  }

  // By hand, Instagram is counted apart: sending there is not being live there.
  const counted = active.filter((c) => c !== instagram);
  const up = counted.filter(
    (c) => !c.note && (c.channel !== "instagram" || c.started) && Object.values(c.relay ?? {}).includes("sending"),
  );
  // Counted only when its platform said so. The rest may have no way to say.
  const sending = up.filter((c) => c.confirm === "yes");
  const unasked = up.filter((c) => !c.confirm).map((c) => CHANNEL_LABELS[c.channel]);
  // Instagram ended its live: said first, with the button under it.
  const dark = active.some((c) => c.over);
  const noted = counted.filter((c) => c.note && !c.over).map((c) => CHANNEL_LABELS[c.channel]);
  const late = counted.filter((c) => !c.note && c.confirm === "late" && !c.over).map((c) => CHANNEL_LABELS[c.channel]);
  const pending = up.filter((c) => c.confirm === "waiting").map((c) => CHANNEL_LABELS[c.channel]);
  const checking = [...late, ...pending];
  const stopped = active
    .filter((c) => Object.values(c.relay ?? {}).includes("retrying"))
    .map((c) => {
      const tallOnly = c.relay?.tall === "retrying" && c.relay.wide === "sending";
      const wideOnly = c.relay?.wide === "retrying" && c.relay.tall === "sending";
      return `${CHANNEL_LABELS[c.channel]}${tallOnly ? " tall" : wideOnly ? " wide" : ""}`;
    });
  const notes = [
    dark ? "Instagram ended this live." : "",
    kind === "practice" ? "Anyone with the link to /live/rehearsal can watch." : "",
    noted.length ? `Check ${listNames(noted)} below.` : "",
    checking.length ? `Still checking ${listNames(checking)}.` : "",
    unasked.length ? `Sending to ${listNames(unasked)}, can't check.` : "",
    stopped.length ? `${listNames(stopped)} stopped, trying again.` : "",
    active.some((c) => c.making && !c.note) ? "Getting Instagram ready." : "",
    !instagram
      ? ""
      : Object.values(instagram.relay ?? {}).includes("sending")
        ? "Sending to Instagram. Press Go live there."
        : instagram.note
          ? ""
          : "Getting Instagram ready.",
  ].filter(Boolean);
  const verb = kind === "public" ? "Live" : "Rehearsing";
  const waiting = noted.length || late.length || stopped.length ? "Not on air yet" : "Starting";
  return {
    alert: dark,
    title: dark
      ? "Instagram is off air"
      : !counted.length
        ? verb
        : sending.length
          ? `${verb} on ${sending.length} of ${counted.length}`
          : unasked.length && waiting === "Starting"
            ? "Sending"
            : waiting,
    line:
      notes.join(" ") ||
      (sending.length === counted.length ? "Everything is sending." : sending.length ? "Starting." : "Nothing is on air yet."),
  };
}
