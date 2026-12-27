import { CHANNEL_LABELS, type Channel, type ChannelState, type Shape } from "../../lib/live-network";
import type { SocialKind } from "../../lib/social-destinations";
import type { PageState } from "./types";

export type Status = { label: string; detail?: string; tone: "ok" | "alert" | "quiet" };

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
): Status {
  // End could not close it: said until it is known to be closed, whatever the switch says now.
  if (unended) return { label: "Check it", tone: "alert" };
  // Off is only true once the relay no longer reports it, and a silent relay reports nothing.
  if (!channel.enabled) {
    if (unknown) return { label: "Unknown", tone: "quiet" };
    if ((receiving || ended) && silent) return { label: "No answer", tone: "alert" };
    return { label: receiving && channel.relay ? "Stopping" : "Off", tone: "quiet" };
  }
  if (!channel.ready) return { label: "Not set up", tone: "alert" };
  if (unknown) return { label: "Unknown", tone: "quiet" };
  if (ended) return silent ? { label: "No answer", tone: "alert" } : { label: "Ended", tone: "quiet" };
  if (!receiving) {
    if (kind === "practice") return { label: PRACTICE[channel.channel], tone: "quiet" };
    if (channel.channel === "instagram") return { label: "You press Go live", tone: "quiet" };
    const label = channel.channel === "youtube" ? privacy[0].toUpperCase() + privacy.slice(1) : "Public";
    return { label, tone: "ok" };
  }
  if (silent) return { label: "No answer", tone: "alert" };
  if (channel.note) return { label: "Check it", detail: channel.note, tone: "alert" };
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
  if (channel.channel === "instagram") {
    return { label: "Press Go live", detail: "Getting your video", tone: "alert" };
  }
  return { label: "On air", tone: "ok" };
}

function listNames(names: string[]) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** `problems` is what End could not close, or undefined if it was pressed somewhere else. */
export function endedHeadline(
  problems: { channel: Channel }[] | undefined,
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
  const names = problems?.map((p) => CHANNEL_LABELS[p.channel]) ?? [];
  const clean = unsaved ? "Ended, but not saved" : problems ? "Ended everywhere" : "Ended";
  const ended = names.length ? `Ended, check ${listNames(names)}` : clean;
  return {
    // The camera is back and nobody can see it.
    title: held && source && returned ? "Ended. Nobody can see you." : ended,
    line: !held
      ? "Stream again any time."
      : source
        ? "Stop OBS or the phone app, then press Allow a new live."
        : "Restarting is blocked for 5 minutes.",
  };
}

export function headline(
  channels: ChannelState[],
  kind: SocialKind,
  receiving: boolean,
  privacy: PageState["settings"]["privacy"],
  silent = false,
): { title: string; line: string } {
  const active = channels.filter((c) => c.enabled && c.ready);
  const instagram = active.find((c) => c.channel === "instagram");
  const pressInstagram = instagram ? "Instagram waits for you to press Go live." : "";

  if (silent && receiving) {
    return {
      title: "Server isn't responding",
      line: "Your channels may not be getting video. Stop OBS or the phone app and start again.",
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
      return { title: "Not announced", line: "Anyone with the link to /live/rehearsal can watch." };
    }
    const goingPublic = active
      .filter((c) => c.channel !== "instagram" && (c.channel !== "youtube" || privacy === "public"))
      .map((c) => CHANNEL_LABELS[c.channel]);
    const first = goingPublic.length
      ? `${listNames(goingPublic)} ${goingPublic.length === 1 ? "goes" : "go"} public as soon as you stream.`
      : "Nothing goes public on its own.";
    const count = COUNT_WORDS[active.length];
    const unready = channels.filter((c) => c.enabled && !c.ready).map((c) => CHANNEL_LABELS[c.channel]);
    const setup = unready.length ? `${listNames(unready)} ${unready.length === 1 ? "needs" : "need"} setup.` : "";
    return {
      title: `Ready for ${count} ${active.length === 1 ? "channel" : "channels"}`,
      line: [first, pressInstagram, setup].filter(Boolean).join(" "),
    };
  }

  // Instagram is counted apart: sending there is not being live there.
  const counted = active.filter((c) => c.channel !== "instagram");
  const sending = counted.filter((c) => !c.note && Object.values(c.relay ?? {}).includes("sending"));
  const noted = counted.filter((c) => c.note).map((c) => CHANNEL_LABELS[c.channel]);
  const stopped = active
    .filter((c) => Object.values(c.relay ?? {}).includes("retrying"))
    .map((c) => {
      const tallOnly = c.relay?.tall === "retrying" && c.relay.wide === "sending";
      const wideOnly = c.relay?.wide === "retrying" && c.relay.tall === "sending";
      return `${CHANNEL_LABELS[c.channel]}${tallOnly ? " tall" : wideOnly ? " wide" : ""}`;
    });
  const notes = [
    kind === "practice" ? "Anyone with the link to /live/rehearsal can watch." : "",
    noted.length ? `Check ${listNames(noted)} below.` : "",
    stopped.length ? `${listNames(stopped)} stopped, trying again.` : "",
    !instagram
      ? ""
      : Object.values(instagram.relay ?? {}).includes("sending")
        ? "Sending to Instagram. Press Go live there."
        : "Getting Instagram ready.",
  ].filter(Boolean);
  const verb = kind === "public" ? "Live" : "Rehearsing";
  const waiting = noted.length || stopped.length ? "Not on air yet" : "Starting";
  return {
    title: !counted.length ? verb : sending.length ? `${verb} on ${sending.length} of ${counted.length}` : waiting,
    line:
      notes.join(" ") ||
      (sending.length === counted.length ? "Everything is sending." : sending.length ? "Starting." : "Nothing is on air yet."),
  };
}
