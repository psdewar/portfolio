import { supabaseAdmin } from "../../lib/supabase-admin";
import { getUserName } from "./facebook";
import { instagramLiveAccount, instagramRefused, probeInstagramLive } from "./instagram-live";
import { getStreamStatus, type StreamPath } from "./live";
import { CHANNELS, type Channel } from "./live-network";
import { getDisabledChannels, getFacebookLogin, getRefreshToken, logRelayError, within } from "./livestream";
import type { SocialKind, SocialPlatform } from "./social-destinations";
import { probeTwitch } from "./twitch";
import { accessToken, forgetAccessToken, streamsExist } from "./youtube";
import { STATUS_FRESH_MS } from "./live-network";

// Every check only reads: nothing is made on any platform.
const CHECK_MS = 6000;
const EXPIRY_WARN_MS = 7 * 86_400_000;
// Ending within this, it may not last the stream.
const EXPIRY_STOP_MS = 86_400_000;

/** `unchecked`: nothing answered, which does not show that anything is broken. */
export type Check = { go: boolean; text: string; unchecked?: boolean; untested?: boolean };
export type Preflight = {
  chat: Check;
  video: Check;
  /** The website needs both servers. */
  website: Check;
  /** The program on the video server that sends to the channels. */
  sender: Check;
  /** Switched-on channels only. */
  channels: Partial<Record<Channel, Check>>;
};

const go = (text: string): Check => ({ go: true, text });
const noGo = (text: string): Check => ({ go: false, text });
const notChecked = (text: string): Check => ({ go: false, text, unchecked: true });

/** A platform saying no, apart from a platform not answering. */
function refused(error: unknown) {
  const { auth, code, status, message } = error as { auth?: boolean; code?: number; status?: number; message?: string };
  return !!auth || code === 190 || status === 401 || /invalid_grant|disconnected| 401:/i.test(message ?? "");
}

const timeLeft = (expiresAt: string | null) => (expiresAt ? Date.parse(expiresAt) - Date.now() : Infinity);
const day = (expiresAt: string) =>
  new Date(expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });

/** No go for one that has ended or ends within a day; a date to renew by for one that ends this week. */
function expiry(what: string, expiresAt: string | null, fix: string): Check | null {
  const left = timeLeft(expiresAt);
  if (left <= 0) return noGo(`${what} expired. ${fix}`);
  if (left < EXPIRY_STOP_MS) return noGo(`${what} ends within a day. ${fix}`);
  return left < EXPIRY_WARN_MS ? go(`Renew by ${day(expiresAt!)}`) : null;
}

async function hasKey(platform: SocialPlatform, kind: SocialKind) {
  const { data, error } = await supabaseAdmin
    .from("social_destinations")
    .select("platform")
    .eq("platform", platform)
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function checkYouTube(kind: SocialKind): Promise<Check> {
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select("live_stream_id, ingest_url, stream_name, tall_stream_name")
    .eq("account", kind === "public" ? "main" : "practice")
    .maybeSingle();
  if (error) throw error;
  if (!data?.live_stream_id || !data.ingest_url || !data.stream_name) return noGo("Not set up. Open it below.");
  const refresh = await getRefreshToken();
  // A kept access token would not notice a login that has since been revoked.
  forgetAccessToken(refresh);
  // One unit of the day's 10,000.
  const there = await streamsExist(await accessToken(refresh), data.live_stream_id, data.tall_stream_name);
  if (there === null) return notChecked("YouTube listed no streams. Check again.");
  return there ? go("Login accepted") : noGo("Its stream was deleted on YouTube. Reconnect it below.");
}

async function checkFacebook(kind: SocialKind): Promise<Check> {
  const login = await getFacebookLogin();
  if (!login) {
    return (await hasKey("facebook", kind)) ? go("Key saved, no login to ask") : noGo("Not set up. Open it below.");
  }
  const ending = login.expired
    ? noGo("Login expired. Renew it below.")
    : expiry("Login", login.expiresAt, "Renew it below.");
  if (ending && !ending.go) return ending;
  await getUserName(login.token);
  return ending ?? go("Login accepted");
}

async function checkTwitch(kind: SocialKind): Promise<Check> {
  if (!(await hasKey("twitch", kind))) return noGo("No stream key. Save it below.");
  return (await probeTwitch()) ? go("Login accepted") : go("Key saved, no login to ask");
}

async function checkInstagram(kind: SocialKind): Promise<Check> {
  const comments = await supabaseAdmin.from("instagram_account").select("expires_at").eq("id", 1).maybeSingle();
  const expiresAt = comments.data?.expires_at ?? null;
  const account = await instagramLiveAccount();
  if (account) {
    await probeInstagramLive(account);
    if ((await instagramRefused()) && !(await hasKey("instagram", kind))) {
      return noGo("Instagram refused to make the last live. Save a stream key below, or replace the live token.");
    }
  } else if (!(await hasKey("instagram", kind))) return noGo("Not set up. Open it below.");
  // Comments never stop the video, so they never say No go.
  const token = expiry("Comment token", expiresAt, "Replace it below.");
  // Reading with the token does not show that it can make a live: only one made does.
  if (account) {
    const made = await supabaseAdmin.from("instagram_live_videos").select("live_id");
    if (made.error) throw made.error;
    if (!made.data.some((row) => row.live_id)) {
      return { ...notChecked("A rehearsal shows it works."), untested: true };
    }
  }
  if (token && !token.go) return go(`But no comments. ${token.text}`);
  return token ?? go(account ? "Login accepted" : "Key saved. You press Go live there.");
}

const CHECKS: Record<Channel, { name: string; run: (kind: SocialKind) => Promise<Check>; fix: string }> = {
  youtube: { name: "YouTube", run: checkYouTube, fix: "Reconnect it below." },
  facebook: { name: "Facebook", run: checkFacebook, fix: "Renew the login below." },
  twitch: { name: "Twitch", run: checkTwitch, fix: "Reconnect it below." },
  instagram: { name: "Instagram", run: checkInstagram, fix: "Replace the live token below." },
};

/** Asked a second time when nothing answers. */
async function twice(check: () => Promise<Check>): Promise<Check> {
  const first = await check();
  return first.unchecked ? check() : first;
}

async function checkChannel(channel: Channel, kind: SocialKind): Promise<Check> {
  const { name, run, fix } = CHECKS[channel];
  return twice(async () => {
    try {
      return await within(run(kind), Date.now() + CHECK_MS);
    } catch (e) {
      logRelayError(`preflight ${channel}`, e);
      return refused(e) ? noGo(`Login refused. ${fix}`) : notChecked(`No answer from ${name}. Check again.`);
    }
  });
}

async function checkChat(path: StreamPath): Promise<Check> {
  const { unreachable } = await getStreamStatus(path);
  return unreachable ? notChecked("No answer. End live and comments need it. Check again.") : go("Answers");
}

/** The sender asks the site only while a camera is on, so without one there is nothing to judge it by. */
async function checkSender(path: StreamPath): Promise<Check> {
  const { source, polledMs, unreachable } = await getStreamStatus(path);
  if (!unreachable && typeof polledMs === "number" && polledMs <= STATUS_FRESH_MS) return go("Running");
  if (!unreachable && source && polledMs !== undefined) return noGo("The camera is on and it is not asking. Restart the stream.");
  return notChecked("It only reports while a camera is on. A rehearsal shows it works.");
}

/** The server that takes the video and sends it on. Its sender starts only when video arrives. */
async function checkVideoServer(): Promise<Check> {
  const url = process.env.NEXT_PUBLIC_WHEP_URL ?? "";
  if (!/^https?:\/\//.test(url)) return noGo("No address saved for it, so it cannot be asked.");
  const res = await fetch(new URL(url).origin, {
    cache: "no-store",
    signal: AbortSignal.timeout(CHECK_MS),
  }).catch(() => null);
  if (!res) return notChecked("No answer. Check the server before you start.");
  return res.status < 500 ? go("Answers") : noGo("It answered with an error. Check the server before you start.");
}

/** One line for the website: what is wrong with either server it needs. */
function website(chat: Check, video: Check): Check {
  const wrong = [
    { name: "Video", check: video },
    { name: "Chat", check: chat },
  ].filter(({ check }) => !check.go);
  if (!wrong.length) return go("");
  const text = wrong.map(({ name, check }) => `${name} server: ${check.text}`).join(" ");
  return wrong.every(({ check }) => check.unchecked) ? notChecked(text) : noGo(text);
}

export async function preflight(kind: SocialKind): Promise<Preflight> {
  const disabled = await getDisabledChannels();
  const on = CHANNELS.filter((channel) => !disabled.has(channel));
  const path: StreamPath = kind === "public" ? "live" : "rehearsal";
  const [chat, video, sender, ...checks] = await Promise.all([
    twice(() => checkChat(path)),
    twice(checkVideoServer),
    checkSender(path),
    ...on.map((channel) => checkChannel(channel, kind)),
  ]);
  return { chat, video, sender, website: website(chat, video), channels: Object.fromEntries(on.map((channel, i) => [channel, checks[i]])) };
}
