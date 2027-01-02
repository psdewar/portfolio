import type { SocialKind } from "./social-destinations";

export const CHANNELS = ["youtube", "facebook", "twitch", "instagram"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  twitch: "Twitch",
  instagram: "Instagram",
};

export type Shape = "wide" | "tall";

/** What the relay last reported. Older than STATUS_FRESH_MS means the server stopped reporting. */
export type RelayState = "sending" | "retrying";
export const STATUS_FRESH_MS = 45_000;
// On air, this long without the streaming server asking is said out loud. It asks every 15 s.
export const SILENT_MS = 25_000;

export type ChannelState = {
  channel: Channel;
  enabled: boolean;
  /** A key, login or channel is saved, so video can be sent. */
  ready: boolean;
  shapes: Shape[];
  /** Null when nothing fresh has been reported. A shape is absent until the relay reports it. */
  relay: Partial<Record<Shape, RelayState>> | null;
  /** When the relay last reported. */
  reported?: number;
  /** The platform did not answer: whether it is on air is not known. */
  unchecked?: boolean;
  /** Why it is failing while live. */
  note?: string;
  /** The note is not one that may clear by itself. */
  urgent?: boolean;
  /** Instagram: the site makes the live, and whether it has started it. */
  auto?: boolean;
  started?: boolean;
  /** Instagram: asked for a live, and no answer yet. */
  making?: boolean;
  /** Instagram: no answer and no key, so the site has stopped trying. */
  retry?: boolean;
  /** Instagram ended its live while the camera still sends. */
  over?: boolean;
  /** Whether the platform says it is on air. Absent where the site has no way to ask. */
  confirm?: "yes" | "waiting" | "late";
};

export type ChannelStates = Record<SocialKind, ChannelState[]>;

export const CHANNEL_SHAPES: Record<Channel, readonly Shape[]> = {
  youtube: ["wide", "tall"],
  facebook: ["wide"],
  twitch: ["wide"],
  instagram: ["tall"],
};

export type RelayOutput = { channel: Channel; shape: Shape; url: string };

/** Opens with `ok` so the relay can tell "every channel is off" from an empty failed reply. */
export function formatRelayV2(outputs: RelayOutput[]): string {
  const sorted = [...outputs].sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel));
  return `ok\n${sorted.map(({ shape, channel, url }) => `${shape} ${channel} ${url}\n`).join("")}`;
}

export type RelayReport = { platform: Channel; shape: Shape; state: RelayState };

/** Parses `youtube.wide:sending,instagram.tall:retrying`. Null when any item is invalid. */
export function parseRelayState(csv: string): RelayReport[] | null {
  if (!csv) return [];
  const reports = new Map<string, RelayReport>();
  for (const item of csv.split(",")) {
    const match = /^([a-z]+)\.(wide|tall):(sending|retrying)$/.exec(item);
    if (!match) return null;
    const [, platform, shape, state] = match as unknown as [string, Channel, Shape, RelayState];
    if (!CHANNELS.includes(platform) || !CHANNEL_SHAPES[platform].includes(shape)) return null;
    if (reports.has(`${platform}.${shape}`)) return null;
    reports.set(`${platform}.${shape}`, { platform, shape, state });
  }
  return [...reports.values()];
}

/** What the relay's checker heard and saw: whole seconds each has lasted, 0 is fine. */
export type Signal = {
  quiet: number;
  faint: number;
  one: number;
  black: number;
  still: number;
  /** The picture arriving well below its normal rate. Not sent by every relay. */
  slow?: number;
};

/** The newest stop in the arriving picture: how long it was, and how long ago it came back. */
export type Gap = { gap: number; ago: number };

const whole = (params: URLSearchParams, name: string) => {
  const value = params.get(name) ?? "";
  return /^\d+$/.test(value) ? Number(value) : null;
};

/** Read on its own: the relay sends it with `chk=0` too, and it is not a reading of sound or picture. */
export function parseGap(params: URLSearchParams): Gap | null {
  const [gap, ago] = [whole(params, "gap"), whole(params, "gap_ago")];
  return !gap || ago === null ? null : { gap, ago };
}

/** `chk=1` with all five. Anything else is not checked (null), never fine. */
export function parseSignal(params: URLSearchParams): Signal | null {
  if (params.get("chk") !== "1") return null;
  const read = (name: string) => whole(params, name);
  const [quiet, faint, black, still] = ["quiet", "faint", "black", "still"].map(read);
  // Mono sound has no sides to lose.
  const one = params.get("one") === "na" ? 0 : read("one");
  if (quiet === null || faint === null || one === null || black === null || still === null) return null;
  const slow = read("slow");
  return { quiet, faint, one, black, still, ...(slow === null ? {} : { slow }) };
}

const YOUTUBE_TAGS_MAX = 500;

/** Gambling and the game rating are left as set on Twitch. */
export const TWITCH_LABELS = [
  { id: "ProfanityVulgarity", label: "Strong language" },
  { id: "SexualThemes", label: "Sexual themes" },
  { id: "DrugsIntoxication", label: "Drugs or intoxication" },
  { id: "ViolentGraphic", label: "Violence" },
  { id: "DebatedSocialIssuesAndPolitics", label: "Politics and social issues" },
] as const;

/** YouTube counts a comma between tags, and quotes around any tag with a space. */
export function cleanYouTubeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  let used = -1;
  return tags.flatMap((raw) => {
    const tag = raw.replace(/[<>,"]/g, "").replace(/\s+/g, " ").trim();
    const cost = tag.length + (tag.includes(" ") ? 2 : 0) + 1;
    if (!tag || tag.length > 100 || seen.has(tag.toLowerCase()) || used + cost > YOUTUBE_TAGS_MAX) return [];
    seen.add(tag.toLowerCase());
    used += cost;
    return [tag];
  });
}

export function cleanTwitchTags(tags: string[]): string[] {
  const unique = new Map<string, string>();
  for (const raw of tags) {
    const tag = Array.from(raw.replace(/[^\p{L}\p{N}]/gu, "")).slice(0, 25).join("");
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
  }
  return [...unique.values()].slice(0, 10);
}

/** Twitch forbids sending viewers elsewhere, so our own links come out of the title. */
export function cleanTwitchTitle(title: string): string {
  const text = title
    .replace(/(?:https?:\/\/)?(?:[\w-]+\.)*peytspencer\.com(?:[/?#]\S*)?/gi, "")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s|:@,-]+|[\s|:@,-]+$/g, "");
  return Array.from(text).slice(0, 140).join("") || "Live";
}

const EMAIL_WINDOW_MS = 6 * 60 * 60 * 1000;

export function emailCutoff(now = Date.now()): string {
  return new Date(now - EMAIL_WINDOW_MS).toISOString();
}
