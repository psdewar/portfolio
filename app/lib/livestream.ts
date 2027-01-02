import { after } from "next/server";
import { supabaseAdmin } from "../../lib/supabase-admin";
import { getStreamStatus, type StreamPath } from "./live";
import { CHAT_TIMEOUT_MS, PLATFORM_TIMEOUT_MS, ingest, noteChannels, type ChannelNotes, type ChatMessage, noteReader, ON_MARK, AGAIN_MARK } from "./live-chat";
import { instagramAccount, listLiveMediaComments, listLiveSetups, type LiveSetup } from "./instagram";
import {
  createInstagramLive,
  noteInstagramRefused,
  instagramLiveAccount,
  isInstagramLiveGone,
  isMissingTable,
  listUnifiedComments,
  listUnifiedLiveSetups,
  readInstagramLive,
  setInstagramLive,
  type InstagramLiveAccount,
} from "./instagram-live";
import {
  assertUserToken,
  checkLiveComments,
  createLiveVideo,
  deleteLiveVideo,
  endLiveVideo,
  getLiveVideoStatus,
  isOverStatus,
  isLiveVideoOpen,
  PageLoginError,
  openLiveComments,
  readLiveVideo,
  readOlderComments,
  spareCall,
  updateLiveVideo,
  type FacebookPrivacy,
} from "./facebook";
import {
  CHANNELS,
  CHANNEL_SHAPES,
  SILENT_MS,
  STATUS_FRESH_MS,
  emailCutoff,
  parseRelayState,
  type Channel,
  type ChannelState,
  type ChannelStates,
  type RelayOutput,
  type Shape,
  type Gap,
  type Signal,
} from "./live-network";
import { notifySubscribers } from "./notify";
import {
  SOCIAL_KINDS,
  SOCIAL_PLATFORMS,
  type SocialDestinationState,
  type SocialKind,
  type SocialPlatform,
} from "./social-destinations";
import {
  accessToken,
  bindBroadcast,
  completeBroadcast,
  deleteBroadcast,
  findStrayBroadcast,
  isMadeOnTheSpot,
  unbindBroadcast,
  getBroadcast,
  insertBroadcast,
  isBroadcastOpen,
  ensureLiveStream,
  listChatMessages,
  sendChatMessage,
  setThumbnail,
  setVideoMetadata,
  setPaidPromotion,
  addToPlaylist,
  updateBroadcast,
  TALL_STREAM_TITLES,
  YOUTUBE_ACCOUNTS,
  type BroadcastSpec,
  type Privacy,
  type YouTubeAccount,
} from "./youtube";
import {
  ensureTwitchChat,
  getTwitchState,
  getTwitchStreamId,
  updateTwitchChannel,
  type TwitchExtras,
} from "./twitch";

const THUMBNAIL_BUCKET = "livestream";
export const THUMBNAIL_PATH = "next-stream";
export const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;

const SETTINGS_COLUMNS =
  "title, description, privacy, thumbnail_path, thumbnail_type, notify_subscribers, embeddable, dvr, made_for_kids, tags, greeting, youtube_playlist_id, paid_promotion, twitch_labels";
const ACCOUNT_COLUMNS =
  "account, channel_title, live_stream_id, ingest_url, stream_name, current_broadcast_id";

export type Settings = {
  title: string;
  description: string;
  privacy: Privacy;
  thumbnail_path: string | null;
  thumbnail_type: string | null;
  notify_subscribers: boolean;
  embeddable: boolean;
  dvr: boolean;
  made_for_kids: boolean;
  tags: string[];
  greeting: string;
  youtube_playlist_id: string;
  paid_promotion: boolean;
  twitch_labels: string[];
};

type AccountRow = {
  account: YouTubeAccount;
  channel_title: string;
  live_stream_id: string | null;
  ingest_url: string | null;
  stream_name: string | null;
  current_broadcast_id: string | null;
};

/** A failure of our own database, never to be blamed on a platform. */
function dbError(error: { message: string }) {
  return Object.assign(new Error(error.message), { db: true });
}

const isDbError = (error: unknown) => !!(error as { db?: boolean } | null)?.db;

async function getSettings(): Promise<Settings> {
  const { data, error } = await supabaseAdmin
    .from("livestream_settings")
    .select(SETTINGS_COLUMNS)
    .eq("id", 1)
    .single();
  if (error) throw dbError(error);
  return data as Settings;
}

async function getAccount(account: YouTubeAccount): Promise<AccountRow | null> {
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select(ACCOUNT_COLUMNS)
    .eq("account", account)
    .maybeSingle();
  if (error) throw dbError(error);
  return data as AccountRow | null;
}

export async function getRefreshToken(): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select("refresh_token")
    .eq("account", "main")
    .single();
  if (error) throw dbError(error);
  return data.refresh_token;
}

function broadcastSpec(
  account: YouTubeAccount,
  settings: Settings,
  scheduledStart: string,
): BroadcastSpec {
  const isMain = account === "main";
  return {
    title: settings.title || "Live",
    description: isMain ? settings.description : "",
    privacy: isMain ? settings.privacy : "private",
    scheduledStart,
    embeddable: settings.embeddable,
    dvr: settings.dvr,
    madeForKids: settings.made_for_kids,
  };
}

async function applyThumbnail(token: string, broadcastId: string, settings: Settings) {
  if (!settings.thumbnail_path || !settings.thumbnail_type) return;
  const { data, error } = await supabaseAdmin.storage
    .from(THUMBNAIL_BUCKET)
    .download(settings.thumbnail_path);
  if (error) throw dbError(error);
  await setThumbnail(token, broadcastId, data, settings.thumbnail_type);
}

/** Runs one optional write. A refusal is logged and told to the owner, never thrown. */
async function tryExtra(name: string, warnings: string[] | undefined, write: () => Promise<unknown>) {
  try {
    await write();
    return true;
  } catch (e) {
    logRelayError(name, e);
    const why = e instanceof Error ? e.message : String(e);
    warnings?.push(`YouTube did not take the ${name}. ${why.slice(0, 300)}`);
    return false;
  }
}

async function applyMetadata(
  token: string,
  broadcastId: string,
  spec: BroadcastSpec,
  settings: Settings,
  options: { paidChanged?: boolean; warnings?: string[] },
) {
  const { title, description } = spec;
  const { tags, paid_promotion: paid, youtube_playlist_id: playlist } = settings;
  const { warnings } = options;
  await tryExtra("title and tags", warnings, () =>
    setVideoMetadata(token, broadcastId, { title, description, tags }),
  );
  if (paid || options.paidChanged) {
    await tryExtra("paid promotion label", warnings, () => setPaidPromotion(token, broadcastId, paid));
  }
  // Claimed, because adding a video twice lists it twice.
  if (!playlist || !(await claimSetting("youtube_playlisted", `${broadcastId}:${playlist}`))) return;
  if (await tryExtra("playlist", warnings, () => addToPlaylist(token, playlist, broadcastId))) return;
  const released = await supabaseAdmin
    .from("livestream_settings")
    .update({ youtube_playlisted: null })
    .eq("id", 1);
  if (released.error) logRelayError("release playlist", released.error.message);
}

async function claimBroadcast(
  account: YouTubeAccount,
  previous: string | null,
  next: string | null,
): Promise<boolean> {
  const query = supabaseAdmin
    .from("youtube_accounts")
    .update({ current_broadcast_id: next, updated_at: new Date().toISOString() })
    .eq("account", account);
  const { data, error } = await (previous
    ? query.eq("current_broadcast_id", previous)
    : query.is("current_broadcast_id", null)
  ).select("account");
  if (error) throw dbError(error);
  return data.length > 0;
}

// Channel notes that are not faults: when the platform last said it is on air, or was told to go on.
const WAIT_MARK = "wait:";
const CONFIRM_MS = 90_000;
const onAir = () => `${ON_MARK}${Date.now()}`;
// The check itself failed: nothing is known. `-on`: the platform had confirmed it before.
const CANT_MARK = "cant:";
const CANT_ON_MARK = "cant-on:";
const isMark = (note: string) => [END_MARK, ON_MARK, WAIT_MARK, AGAIN_MARK, CANT_MARK, CANT_ON_MARK].some((mark) => note.startsWith(mark));
/** A mark of this kind written during this run. */
const markedSince = (note: string | undefined, mark: string, since: number | null) =>
  !!note?.startsWith(mark) && since !== null && Number(note.slice(mark.length)) >= since;

/** "late" once the platform has gone 90 s without saying it is on air. */
function confirmation(note = "", since: number | null): "yes" | "waiting" | "late" {
  const marked = note.startsWith(ON_MARK) || note.startsWith(WAIT_MARK);
  const at = marked ? Number(note.slice(note.indexOf(":") + 1)) : (since ?? Date.now());
  if (Date.now() - at >= CONFIRM_MS) return "late";
  return note.startsWith(ON_MARK) ? "yes" : "waiting";
}

type KeptAnswer = { path: string; channel: string; on_at: number | null; off_at: number | null };

/** The chat server's note, unless an answer it missed while away says otherwise. */
function latestNote(note: string | undefined, kept: KeptAnswer | undefined, since: number | null) {
  const on = kept?.on_at ?? 0;
  const off = kept?.off_at ?? 0;
  const told = note?.startsWith(ON_MARK) ? Number(note.slice(ON_MARK.length)) : 0;
  if (on > off && on > told && since !== null && on >= since) return `${ON_MARK}${on}`;
  return told && off >= on && off > told ? "" : note;
}

// A show's last "on air" answer this old says nothing about what is sending now.
const DARK_MS = 10 * 60_000;
/** The platform said it is on air, and later that it is not. */
const wentDark = (kept: KeptAnswer | undefined) =>
  !!kept?.on_at && (kept.off_at ?? 0) > kept.on_at && Date.now() - kept.on_at < DARK_MS;

export async function syncBroadcast(
  account: YouTubeAccount,
  options: {
    update?: boolean;
    scheduledStart?: string | null;
    /** The date already saved: used only when there is no open broadcast to keep one. */
    savedStart?: string | null;
    thumbnail?: boolean;
    create?: boolean;
    paidChanged?: boolean;
    warnings?: string[];
    /** Told the status of the broadcast as it was found. */
    seen?: (lifeCycleStatus: string | undefined) => void;
  } = {},
): Promise<string | null> {
  const row = await getAccount(account);
  if (!row?.live_stream_id) throw new Error(`YouTube ${account} is not connected`);
  const settings = await getSettings();
  const token = await accessToken(await getRefreshToken());
  const existing = row.current_broadcast_id
    ? await getBroadcast(token, row.current_broadcast_id)
    : undefined;
  options.seen?.(existing?.status.lifeCycleStatus);

  const now = new Date();
  const start = options.scheduledStart || (isBroadcastOpen(existing) ? null : options.savedStart);
  const requested = start ? new Date(start) : null;
  // With no new date, an open broadcast keeps its own, even one already past.
  const kept = !requested && isBroadcastOpen(existing) ? existing.snippet.scheduledStartTime : null;
  const scheduledStart = kept ?? (requested && requested > now ? requested : now).toISOString();
  const spec = broadcastSpec(account, settings, scheduledStart);

  if (isBroadcastOpen(existing)) {
    if (options.update) {
      await updateBroadcast(token, existing, spec);
      if (account === "main") await applyMetadata(token, existing.id, spec, settings, options);
    }
    if (existing.contentDetails.boundStreamId !== row.live_stream_id) {
      await bindBroadcast(token, existing.id, row.live_stream_id);
    }
    if (options.thumbnail && account === "main") await applyThumbnail(token, existing.id, settings);
    return existing.id;
  }

  if (options.create === false) return null;

  const stray = requested ? null : await findStrayBroadcast(token, spec, row.live_stream_id);
  // Nothing is made while it could not be saved: a write that changes nothing goes first.
  if (!stray) {
    const probe = await supabaseAdmin
      .from("youtube_accounts")
      .update({ account })
      .eq("account", account)
      .select("current_broadcast_id");
    if (probe.error) throw dbError(probe.error);
    // Another poll saved one since the row was read: theirs is used, and no second one is made.
    const saved = probe.data?.[0]?.current_broadcast_id;
    if (saved && saved !== row.current_broadcast_id) return saved;
  }
  const id = stray ?? (await insertBroadcast(token, spec));
  let claimed: boolean;
  try {
    claimed = await claimBroadcast(account, row.current_broadcast_id, id);
  } catch (e) {
    // A picked-up one is left: another poll may be saving it too. One made here is deleted, as a public
    // one would be listed as upcoming, but only if the row reads and does not hold it.
    const unheld = !stray && (await getAccount(account).then((r) => r?.current_broadcast_id !== id, () => false));
    if (unheld) await deleteBroadcast(token, id).catch((err) => logRelayError("delete unsaved broadcast", err));
    throw e;
  }
  if (!claimed) {
    const winner = await getAccount(account);
    // Two polls can pick up the same stray: the winner's is not deleted.
    if (winner?.current_broadcast_id !== id) await deleteBroadcast(token, id);
    if (!winner?.current_broadcast_id) throw new Error(`YouTube ${account} broadcast claim failed`);
    return winner.current_broadcast_id;
  }
  // Bound last: without a stream it cannot start, so an unsaved one never goes public.
  await bindBroadcast(token, id, row.live_stream_id);
  if (account === "main") {
    await applyMetadata(token, id, spec, settings, options);
    await applyThumbnail(token, id, settings);
  }
  if (account === "practice" && row.current_broadcast_id) {
    await deleteBroadcast(token, row.current_broadcast_id).catch((e) =>
      logRelayError("delete previous rehearsal broadcast", e),
    );
  }
  return id;
}

/** The date was cleared, so the upcoming listing it made goes too. Never one that is starting or on air. */
export async function cancelScheduledBroadcast(warnings: string[]) {
  const row = await getAccount("main");
  if (!row?.current_broadcast_id) return;
  const token = await accessToken(await getRefreshToken());
  const existing = await getBroadcast(token, row.current_broadcast_id);
  if (
    !existing ||
    !["created", "ready"].includes(existing.status.lifeCycleStatus) ||
    Date.parse(existing.snippet.scheduledStartTime) <= Date.now()
  ) {
    return;
  }
  const kept = "YouTube still lists the old date. Delete it in YouTube Studio.";
  const { live, source, unreachable } = await getStreamStatus("live");
  if (live || source || unreachable) {
    warnings.push(kept);
    return;
  }
  if (!(await claimBroadcast("main", existing.id, null))) return;
  await deleteBroadcast(token, existing.id).catch((e) => {
    logRelayError("delete scheduled broadcast", e);
    warnings.push(kept);
  });
}

const EMAIL_TRIES = 3;

/** `failed:<tries>:<when>` stands in for the id while an email that reached nobody waits to go again. */
function failedTries(id: string | null | undefined): number {
  const [mark, tries, at] = (id ?? "").split(":");
  return mark === "failed" && Number(at) > Date.parse(emailCutoff()) ? Number(tries) : 0;
}

// One email per live. `notified_at` is when the emailed live was last seen, so drops never re-arm it.
const DROP_MS = 30 * 60_000;
/** A live last seen after this is the same one, back from a drop. */
const dropCutoff = (since: number) => new Date(since - DROP_MS).toISOString();

// `announced_since` is when a live that sends no email was last seen.
// The window counts back from when this live began, so one that started inside it never emails partway through.
async function notifyOnce(broadcastId: string, since: number | null) {
  const cutoff = emailCutoff(since ?? undefined);
  const before = await supabaseAdmin.from("livestream_settings").select("notified_broadcast_id").eq("id", 1).single();
  if (before.error) throw before.error;
  const stamp = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ notified_broadcast_id: broadcastId, notified_at: stamp })
    .eq("id", 1)
    .eq("notify_subscribers", true)
    .or(`notified_at.is.null,notified_at.lt.${cutoff}`)
    .or(`announced_since.is.null,announced_since.lt.${dropCutoff(since ?? Date.now())}`)
    .select("id");
  if (error) throw error;
  if (data.length > 0) return sendGoLiveOnce(broadcastId, failedTries(before.data?.notified_broadcast_id) + 1);
}

/** Gives the claim back only when nobody was reached: a second email is worse than a missed one. */
async function sendGoLiveOnce(broadcastId: string, attempt: number) {
  let reachedNobody = true;
  try {
    const { sent, failed } = await notifySubscribers();
    reachedNobody = sent === 0 && failed > 0;
  } finally {
    if (reachedNobody && attempt < EMAIL_TRIES) {
      const released = await supabaseAdmin
        .from("livestream_settings")
        .update({ notified_broadcast_id: `failed:${attempt}:${Date.now()}`, notified_at: null })
        .eq("id", 1)
        // Not by the time: polls move it on while a slow send is still failing.
        .eq("notified_broadcast_id", broadcastId);
      if (released.error) logRelayError("release email", released.error.message);
    }
  }
}

/**
 * While an emailed live is on air its window stays shut, however long it runs. A later live leaves it
 * alone, and one that began inside the window is marked quiet, so a drop does not make it look new.
 */
async function keepEmailWindow() {
  const { live, since } = await getStreamStatus("live");
  if (!live || since === null) return;
  const { data, error } = await supabaseAdmin
    .from("livestream_settings")
    .select("notified_at, announced_since")
    .eq("id", 1)
    .single();
  if (error) throw error;
  const emailed = Date.parse(data.notified_at ?? "");
  const settings = supabaseAdmin.from("livestream_settings");
  const now = new Date().toISOString();
  let saved;
  if (emailed >= Date.parse(dropCutoff(since))) {
    // Checked again as it is written: a failed email may have just cleared it to go again.
    saved = await settings.update({ notified_at: now }).eq("id", 1).gte("notified_at", dropCutoff(since));
  } else if (emailed >= Date.parse(emailCutoff(since)) || (data.announced_since ?? "") >= dropCutoff(since)) {
    saved = await settings.update({ announced_since: now }).eq("id", 1);
  } else return;
  if (saved.error) throw saved.error;
}

const NOTES = {
  youtube: {
    auth: "Login stopped working. Reconnect YouTube below.",
    other: "YouTube is not accepting it. Trying again.",
  },
  facebook: {
    auth: "Login stopped working. Renew it below.",
    other: "Facebook is not accepting it. Trying again.",
  },
  instagram: {
    auth: "Token stopped working. Replace it below.",
    other: "Instagram is not accepting it. Trying again.",
  },
};

const DB_NOTE = "The site could not reach its saved settings. Trying again.";
const YOUTUBE_ENDED = "YouTube ended this live. Trying to start a new one.";
const ENDED_NOTES: Partial<Record<Channel, string>> = {
  youtube: YOUTUBE_ENDED,
  facebook: "Facebook ended this live. Trying to start a new one.",
};
/** Stands in for a note until `settleNotes` knows whether the one replaced was on air in this run. */
const REPLACED = "replaced";

/** After the reply: only here are the notes already saved read. */
export async function settleNotes(path: StreamPath, notes: ChannelNotes) {
  const cant = (c: Channel) => !!notes[c]?.startsWith(CANT_MARK);
  const channels = (["youtube", "facebook"] as const).filter((c) => notes[c] === REPLACED || notes[c] === null || cant(c));
  if (!channels.length) return;
  const { notes: saved, since } = await getStreamStatus(path);
  for (const channel of channels) {
    const again = markedSince(saved?.[channel], AGAIN_MARK, since);
    const wasOn = markedSince(saved?.[channel], ON_MARK, since) || markedSince(saved?.[channel], CANT_ON_MARK, since);
    if (notes[channel] === null) {
      if (again) delete notes[channel];
    } else if (cant(channel)) {
      if (again) delete notes[channel];
      else if (wasOn) notes[channel] = `${CANT_ON_MARK}${Date.now()}`;
    } else {
      notes[channel] = again || wasOn ? `${AGAIN_MARK}${Date.now()}` : null;
    }
  }
}

function channelNote(channel: keyof typeof NOTES, error: unknown): string {
  if (isDbError(error)) return DB_NOTE;
  if (error instanceof PageLoginError) return error.message;
  const { auth, code } = error as { auth?: boolean; code?: number };
  return NOTES[channel][auth || code === 190 ? "auth" : "other"];
}

/** No answer: a timeout, the network, a server error or an unreadable reply. */
function isCheckFailure(error: unknown) {
  if (isDbError(error)) return false;
  const { name, status = 0 } = error as { name?: string; status?: number };
  return status >= 500 || ["TimeoutError", "AbortError", "TypeError", "SyntaxError"].includes(name ?? "");
}

const cantCheck = () => `${CANT_MARK}${Date.now()}`;

/**
 * The note for a saved live that could not be read. It may be the last show's, so a check with no answer
 * is excused only for a live its platform confirmed, or the site started, in this camera run.
 */
async function unreadNote(path: StreamPath, channel: keyof typeof NOTES, error: unknown): Promise<string> {
  if (isCheckFailure(error)) {
    const { notes, since } = await getStreamStatus(path);
    const marks = [ON_MARK, CANT_ON_MARK, AGAIN_MARK, WAIT_MARK];
    // Instagram's notes are saved as they are; the others are settled against the saved one.
    if (marks.some((mark) => markedSince(notes?.[channel], mark, since))) {
      return channel === "instagram" ? `${CANT_ON_MARK}${Date.now()}` : cantCheck();
    }
  }
  return channelNote(channel, error);
}

async function youtubeLine(path: StreamPath, notes: ChannelNotes = {}): Promise<string | null> {
  const account: YouTubeAccount = path === "live" ? "main" : "practice";
  const row = await getAccount(account);
  // The site and the other channels are live even when YouTube is not.
  const emailAnyway = () =>
    path === "live" ? notifyWithoutYouTube().catch((e) => logRelayError("notify", e)) : undefined;
  if (!row?.live_stream_id || !row.ingest_url || !row.stream_name) {
    await emailAnyway();
    return null;
  }
  let found: string | undefined;
  try {
    const broadcastId = await syncBroadcast(account, { seen: (status) => (found = status) });
    notes.youtube =
      found === "live" ? onAir() : !found || found === "complete" || found === "revoked" ? REPLACED : null;
    // Ended or dropped while this was being made: nobody gets an email about it.
    if (path === "live" && broadcastId) {
      const room = await getStreamStatus(path);
      if (room.live && room.since !== null && !room.held && !room.unreachable) {
        await notifyOnce(broadcastId, room.since).catch((e) => logRelayError("notify", e));
      }
    }
  } catch (e) {
    // Read before the failure: YouTube itself said the broadcast was over.
    const unread = !found && !!row.current_broadcast_id;
    notes.youtube =
      found === "complete" || found === "revoked"
        ? YOUTUBE_ENDED
        : found === "live" && isCheckFailure(e)
          ? onAir()
          : unread
            ? await unreadNote(path, "youtube", e)
            : channelNote("youtube", e);
    logRelayError(`youtube broadcast ${path}`, e);
    await emailAnyway();
  }
  return `${row.ingest_url}/${row.stream_name}`;
}

/** The address is the same every time, so it can be given without asking YouTube. */
async function youtubeLastLine(path: StreamPath): Promise<string | null> {
  const row = await getAccount(path === "live" ? "main" : "practice");
  if (!row?.live_stream_id || !row.ingest_url || !row.stream_name) return null;
  return `${row.ingest_url}/${row.stream_name}`;
}

const CHAT_GONE = /liveChatEnded|liveChatNotFound|liveChatDisabled/;

async function saveChatId(account: YouTubeAccount, liveChatId: string | null, broadcastId: string | null) {
  const { error } = await supabaseAdmin
    .from("youtube_accounts")
    .update({ live_chat_id: liveChatId, chat_broadcast_id: broadcastId })
    .eq("account", account);
  if (error) throw error;
}

// A comment read costs 5 of the 10,000 units YouTube allows a day, so the relay's 5 second
// asks become one read about every 15. Streaming costs the same and reopens every 10 seconds.
const YOUTUBE_COMMENTS_EVERY_MS = 14_000;
// A very long live reads less often, to leave units for ending it and starting the next one.
const YOUTUBE_LONG_LIVE_MS = 2.5 * 60 * 60_000;
const YOUTUBE_LONG_LIVE_EVERY_MS = 59_000;
const YOUTUBE_QUOTA_WAIT_MS = 60 * 60_000;
// Longer than the longest usual wait, so a later ask can tell this pause from a turn not yet due.
const YOUTUBE_RATE_WAIT_MS = 75_000;

/**
 * What one ask learnt: comments read (the count), nothing because no read was due (null), or that
 * comments cannot be read now ("down"). Only a count may clear a fault.
 */
export type ChatRead = number | null | "down";

// For this table `updated_at` is when comments are next due: nothing else reads it.
async function delayYouTubeChat(account: YouTubeAccount, ms: number) {
  const { error } = await supabaseAdmin
    .from("youtube_accounts")
    .update({ updated_at: fromNow(ms) })
    .eq("account", account);
  if (error) throw error;
}

// Where in each chat the chat server has taken comments to. Per server instance: a new one gets only
// YouTube's newest.
const youtubeChatAt = new Map<string, string>();

export async function syncYouTubeChat(path: StreamPath): Promise<ChatRead> {
  const account = path === "live" ? "main" : "practice";
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select("current_broadcast_id, live_chat_id, chat_broadcast_id, updated_at")
    .eq("account", account)
    .maybeSingle();
  if (error) throw error;
  const { held, since } = await getStreamStatus(path);
  // An ended live has no comments left to read.
  if (held) return null;
  // Video is coming in and there is no broadcast to read.
  if (!data?.current_broadcast_id) return since === null ? null : "down";
  if (Date.parse(data.updated_at) - Date.now() > YOUTUBE_LONG_LIVE_EVERY_MS) return "down";
  const long = since !== null && Date.now() - since > YOUTUBE_LONG_LIVE_MS;
  const every = long ? YOUTUBE_LONG_LIVE_EVERY_MS : YOUTUBE_COMMENTS_EVERY_MS;
  const claim = await supabaseAdmin
    .from("youtube_accounts")
    .update({ updated_at: fromNow(every) })
    .eq("account", account)
    .lte("updated_at", fromNow(0))
    .select("account");
  if (claim.error) throw claim.error;
  if (claim.data.length === 0) return null;
  try {
    const token = await accessToken(await getRefreshToken());
    let liveChatId = data.chat_broadcast_id === data.current_broadcast_id ? data.live_chat_id : null;
    if (!liveChatId) {
      const broadcast = await getBroadcast(token, data.current_broadcast_id);
      liveChatId = broadcast?.snippet.liveChatId ?? null;
      if (!isBroadcastOpen(broadcast) || !liveChatId) return "down";
      await saveChatId(account, liveChatId, data.current_broadcast_id);
    }
    const chat = liveChatId;
    const { messages, waitMs, next } = await listChatMessages(token, chat, youtubeChatAt.get(chat)).catch((e) => {
      // A place YouTube no longer knows is not asked for again.
      if (!/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(String(e))) youtubeChatAt.delete(chat);
      throw e;
    });
    if (waitMs > every) await delayYouTubeChat(account, waitMs);
    const taken = await ingest(path, "youtube", messages);
    if (next) youtubeChatAt.set(chat, next);
    return taken;
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    if (CHAT_GONE.test(why)) {
      await saveChatId(account, null, null);
      return "down";
    }
    // Only comments wait: video, End live and the next broadcast never look at this.
    if (/quotaExceeded|dailyLimitExceeded/.test(why)) await delayYouTubeChat(account, YOUTUBE_QUOTA_WAIT_MS);
    else if (/rateLimitExceeded/i.test(why)) await delayYouTubeChat(account, YOUTUBE_RATE_WAIT_MS);
    else throw e;
    logRelayError(`youtube comments paused ${path}`, e);
    return "down";
  }
}

async function socialLine(platform: SocialPlatform, path: StreamPath): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("social_destinations")
    .select("stream_url, stream_key")
    .eq("platform", platform)
    .eq("kind", path === "live" ? "public" : "practice")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // Twitch has no private audience: this flag receives the video without airing it.
  const suffix = platform === "twitch" && path !== "live" ? "?bandwidthtest=true" : "";
  return `${data.stream_url}${data.stream_key}${suffix}`;
}

export async function getFacebookLogin() {
  const { data, error } = await supabaseAdmin
    .from("facebook_account")
    .select("access_token, user_name, expires_at")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) return null;
  return {
    token: data.access_token as string,
    userName: data.user_name as string,
    expiresAt: data.expires_at as string | null,
    expired: !!data.expires_at && new Date(data.expires_at).getTime() <= Date.now(),
  };
}

async function getFacebookVideo(kind: SocialKind) {
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .select("*")
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw dbError(error);
  return data;
}

async function claimFacebookVideo(
  kind: SocialKind,
  previous: string | null,
  next: { id: string; streamUrl: string },
  counts?: { replaced: number; refused: number; made_at: string },
): Promise<boolean> {
  const values = {
    live_video_id: next.id,
    stream_url: next.streamUrl,
    // Just made and not yet on air, so the next poll reads it.
    updated_at: fromNow(0),
    ...counts,
  };
  if (!previous) {
    const { error } = await supabaseAdmin.from("facebook_live_videos").insert({ kind, ...values });
    if (error?.code === "23505") return false;
    if (error) throw dbError(error);
    return true;
  }
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update(values)
    .eq("kind", kind)
    .eq("live_video_id", previous)
    .select("kind");
  if (error) throw dbError(error);
  return data.length > 0;
}

// How far past a due status read a stopped video is still given the stream. Meta allows 2 to 3
// minutes to come back to the same address.
const FACEBOOK_RESUME_MS = 3 * 60_000;

// Meta allows this app 200 calls an hour for its one user, everything counted. An hour of live is
// about 80 reads and 72 comment streams. One read serves the page, the replacing of a live and the
// comments, on every third relay poll. Under 45 seconds, so a poll a little early still takes its turn.
const FACEBOOK_STATUS_EVERY_MS = 35_000;
// After Meta says there have been too many calls.
const FACEBOOK_LIMITED_MS = 2 * 60_000;
// Until a live is first on air, every poll reads it, for no longer than this.
const FACEBOOK_STARTING_MS = 120_000;
// A live made in this camera run is replaced no sooner than this after it was made, longer each time,
// so lives that keep ending are not remade in a rush.
const FACEBOOK_EARLY_MS = [30_000, 30_000, 60_000, 120_000];
// How long a replaced live must last before the next replacement counts as the first again.
const FACEBOOK_SETTLED_MS = 120_000;
// A replacement Facebook would not make is asked for again after this long, then this, then this.
const FACEBOOK_AGAIN_MS = [15_000, 30_000, 40_000];

// A compare and set on the due time, so of two server instances only one writes.
async function setReadDue(
  kind: SocialKind,
  row: { live_video_id: string; updated_at: string },
  values: { updated_at: string; refused?: number; replaced?: number },
) {
  const { error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update(values)
    .eq("kind", kind)
    .eq("live_video_id", row.live_video_id)
    .eq("updated_at", row.updated_at);
  if (error) throw dbError(error);
}

/** The row as claimed, or null when no status read is due. `updated_at` is when the next one is. */
async function claimStatusCheck(kind: SocialKind, row: NonNullable<Awaited<ReturnType<typeof getFacebookVideo>>>) {
  if (Date.parse(row.updated_at) > Date.now()) return null;
  const next = fromNow(FACEBOOK_STATUS_EVERY_MS);
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ updated_at: next, ...(row.refused !== undefined && { refused: 0 }) })
    .eq("kind", kind)
    .eq("updated_at", row.updated_at)
    .select("kind");
  if (error) throw dbError(error);
  return data.length > 0 ? { ...row, updated_at: next } : null;
}

// While a failed comment stream is waited out, only a read can see that comments stopped. Early
// reads tell that and nothing else: the live is judged, replaced and timed as without them.
// The first comes this long after the failure, over which a short outage is already past.
const FACEBOOK_CONFIRM_MS = 3_000;
// How long a failure is waited out, and a poll's margin.
const FACEBOOK_WATCH_MS = 125_000;
// Under the 15 seconds between polls, so one a little early still takes its turn.
const FACEBOOK_WATCH_EVERY_MS = 10_000;
// No more than 25 early reads in an hour: this many at hand, and one more each so often. Both are
// counted in the database, so however many server instances there are.
const FACEBOOK_WATCH_AT_HAND = 15;
const FACEBOOK_WATCH_EARNED_MS = 6 * 60_000;

/** Reads only to learn whether comments can be read. Before 026 there are no columns, and none is made. */
export async function earlyCommentRead(
  token: string,
  path: StreamPath,
  kind: SocialKind,
  row: NonNullable<Awaited<ReturnType<typeof getFacebookVideo>>>,
) {
  const now = Date.now();
  const failed = Date.parse(row.stream_failed_at ?? "");
  if (!(now - failed >= FACEBOOK_CONFIRM_MS && now - failed <= FACEBOOK_WATCH_MS)) return;
  // Not while Meta's limit, a refused replacement or a second ask is being waited out.
  if (row.refused || Date.parse(row.comments_next_at ?? "") - now > FACEBOOK_STREAM_HOLD_MS) return;
  if (Date.parse(row.updated_at) - now > FACEBOOK_STATUS_EVERY_MS) return;
  const last = Math.max(Date.parse(row.early_read_at ?? "") || 0, Date.parse(row.updated_at) - FACEBOOK_STATUS_EVERY_MS);
  if (last >= failed && now - last < FACEBOOK_WATCH_EVERY_MS) return;
  const spent = Math.max(Date.parse(row.early_budget_at ?? "") || 0, now);
  if (spent - now > (FACEBOOK_WATCH_AT_HAND - 1) * FACEBOOK_WATCH_EARNED_MS) return;
  // A compare and set, so of two polls only one reads.
  const update = supabaseAdmin
    .from("facebook_live_videos")
    .update({ early_read_at: fromNow(0), early_budget_at: new Date(spent + FACEBOOK_WATCH_EARNED_MS).toISOString() })
    .eq("kind", kind);
  if (row.early_read_at) update.eq("early_read_at", row.early_read_at);
  else update.is("early_read_at", null);
  const taken = await update.select("kind");
  if (taken.error) return logRelayError("facebook early read", taken.error.message);
  if (taken.data.length === 0) return;
  try {
    await checkLiveComments(token, row.live_video_id);
  } catch (e) {
    logRelayError("facebook early read", e);
    await noteReader(path, "facebook", true);
    // A limit or a dead login: no more early reads for this failure.
    if (isMetaBackoff(e)) {
      const ended = await supabaseAdmin.from("facebook_live_videos").update({ stream_failed_at: null }).eq("kind", kind);
      if (ended.error) logRelayError("facebook early read", ended.error.message);
    }
  }
}

// The login last seen to be a person's own, and a first live Facebook would not make, which is not
// asked for at every poll. Per server instance.
let userToken = "";
const refusedStarts = new Map<SocialKind, { token: string; until: number; tries: number; error: unknown }>();

const isMetaLimit = (error: unknown) => isMetaBackoff(error) && (error as { code?: number }).code !== 190;

// Made, then neither saved nor deleted. Per server instance.
const unsavedVideos = new Map<SocialKind, { id: string; streamUrl: string }>();

async function facebookVideoLine(
  token: string,
  path: StreamPath,
  kind: SocialKind,
  notes: ChannelNotes,
): Promise<string> {
  const row = await getFacebookVideo(kind);
  let stopped = false;
  let claim: Awaited<ReturnType<typeof claimStatusCheck>> = null;
  if (row) {
    claim = await claimStatusCheck(kind, row);
    if (!claim) {
      after(() => earlyCommentRead(token, path, kind, row));
      return row.stream_url;
    }
    const { notes: saved, since } = await getStreamStatus(path);
    const wasOn = markedSince(saved?.facebook, ON_MARK, since);
    // From when it was made or the camera started, whichever is later.
    const starting = !wasOn && Date.now() - Math.max(Date.parse(row.made_at) || 0, since ?? 0) < FACEBOOK_STARTING_MS;
    try {
      const { status, comments, older } = await readLiveVideo(token, row.live_video_id);
      // Sent to the chat after the reply, which the sender waits for.
      const video = { token, id: row.live_video_id, older: older ?? null };
      after(() => saveFacebookComments(path, comments, since, video));
      notes.facebook = status === "LIVE" ? onAir() : null;
      stopped = status === "LIVE_STOPPED";
      if (stopped && Date.now() - Date.parse(row.updated_at) < FACEBOOK_RESUME_MS) {
        // Put back, so the time it stopped is still counted from the last read that found it live.
        await setReadDue(kind, claim, { updated_at: row.updated_at });
        return row.stream_url;
      }
      // Meta can answer "no such video" once for one that is there: it is over when it says so twice.
      // Before 026 there is nowhere to note the first, so it is asked again at once.
      const again = async () => (await getLiveVideoStatus(token, row.live_video_id)) !== null;
      if (status === null && !row.refused && (row.refused === 0 || (await again()))) {
        if (row.refused === 0) await setReadDue(kind, claim, { updated_at: fromNow(FACEBOOK_AGAIN_MS[0]), refused: 1 });
        return row.stream_url;
      }
      // Over only on a word that says so: an odd status never replaces a running live.
      if (!stopped && !isOverStatus(status)) {
        if (status === "LIVE" && row.replaced && Date.now() - Date.parse(row.made_at) >= FACEBOOK_SETTLED_MS) {
          await setReadDue(kind, claim, { updated_at: claim.updated_at, replaced: 0 });
        }
        // Starting, or on air a read ago and not live now: asked again at the next poll.
        if ((starting || wasOn) && status !== "LIVE") await setReadDue(kind, claim, { updated_at: fromNow(0) });
        return row.stream_url;
      }
      // One word that it is over does not end a live that was just on air: the next poll asks again.
      if (wasOn && status !== null) {
        await setReadDue(kind, claim, { updated_at: fromNow(0) });
        return row.stream_url;
      }
      // Before 026 the time it was made is not saved, and the pace of the reads is the only wait.
      const madeThisRun = Date.parse(row.made_at) >= (since ?? 0);
      if (madeThisRun && Date.now() - Date.parse(row.made_at) < FACEBOOK_EARLY_MS[row.replaced]) return row.stream_url;
    } catch (e) {
      // A live just on air is not called refused for one bad answer: its mark ages into "late" instead.
      if (!wasOn || isCheckFailure(e) || (e as { code?: number }).code === 190) {
        notes.facebook = await unreadNote(path, "facebook", e);
      }
      logRelayError("facebook video status", e);
      after(() => noteReader(path, "facebook", true));
      const limited = isMetaLimit(e);
      if (limited) await backOffComments("facebook_live_videos", { column: "kind", value: kind });
      if (limited || starting) {
        const next = { updated_at: fromNow(limited ? FACEBOOK_LIMITED_MS : 0) };
        await setReadDue(kind, claim, next).catch((err) => logRelayError("facebook retry time", err));
      }
      return row.stream_url;
    }
  }

  let video: { id: string; streamUrl: string };
  const held = row ? undefined : refusedStarts.get(kind);
  if (held && held.token === token && Date.now() < held.until) throw held.error;

  try {
    // A login stays a person's own, and a dead one is refused by the create itself.
    if (token !== userToken) {
      await assertUserToken(token);
      userToken = token;
    }

    const settings = await getSettings();
    const privacy: FacebookPrivacy = kind === "public" ? "EVERYONE" : "SELF";
    // Nothing is made while it could not be saved: a write that changes nothing goes first.
    const probe = await supabaseAdmin.from("facebook_live_videos").update({ kind }).eq("kind", kind);
    if (probe.error) throw dbError(probe.error);
    const spare = unsavedVideos.get(kind);
    video =
      spare && (await getLiveVideoStatus(token, spare.id)) === "UNPUBLISHED"
        ? spare
        : await createLiveVideo(token, {
            title: settings.title || "Live",
            description: kind === "public" ? settings.description : "",
            privacy,
          });
  } catch (e) {
    // Not accepted yet: asked again well before the next ordinary read.
    // A stopped one keeps the ordinary pace, as its time to resume is counted from the due time.
    const limited = isMetaLimit(e);
    if (claim && !stopped && row && (limited || row.refused !== undefined)) {
      const refused = row.refused === undefined ? undefined : Math.min(row.refused + 1, 3);
      const wait = limited ? FACEBOOK_LIMITED_MS : FACEBOOK_AGAIN_MS[(refused ?? 1) - 1];
      const values = { updated_at: fromNow(wait), ...(refused && { refused }) };
      await setReadDue(kind, claim, values).catch((err) => logRelayError("facebook retry time", err));
    }
    if (!row && !isDbError(e)) {
      const tries = held && held.token === token ? Math.min(held.tries + 1, 3) : 1;
      // A few seconds under, so the poll that is due does not come a moment early.
      const wait = (limited ? FACEBOOK_LIMITED_MS : FACEBOOK_AGAIN_MS[tries - 1]) - 5_000;
      refusedStarts.set(kind, { token, until: Date.now() + wait, tries, error: e });
    }
    throw e;
  }
  refusedStarts.delete(kind);
  unsavedVideos.set(kind, video);
  notes.facebook = null;
  // A write that failed deletes nothing: another poll may be saving this same video, and one that
  // is never sent to never shows. It is used by the next poll that needs a video.
  // A first video takes the columns' defaults.
  const counts =
    row?.replaced === undefined
      ? undefined
      : { replaced: Math.min(row.replaced + 1, 3), refused: 0, made_at: fromNow(0) };
  const claimed = await claimFacebookVideo(kind, row?.live_video_id ?? null, video, counts);
  unsavedVideos.delete(kind);
  if (!claimed) {
    const winner = await getFacebookVideo(kind);
    if (winner?.live_video_id !== video.id) await deleteLiveVideo(token, video.id);
    if (!winner) throw new Error(`Facebook ${kind} video claim failed`);
    return winner.stream_url;
  }
  // Given up on: closed, or it could sit there as live.
  if (stopped && row) {
    await endLiveVideo(token, row.live_video_id).catch((e) => logRelayError("end stopped facebook video", e));
  }
  if (kind === "practice" && row) {
    await deleteLiveVideo(token, row.live_video_id).catch((e) =>
      logRelayError("delete previous facebook rehearsal video", e),
    );
  }
  if (row) notes.facebook = REPLACED;
  return video.streamUrl;
}

const FACEBOOK_RAN_OUT = "Facebook login ran out. This live keeps going. Sign in again before the next one.";

/** The login ran out. A sender already up keeps its address, which does not need the login. */
async function expiredFacebookLine(kind: SocialKind, sending: boolean, notes: ChannelNotes): Promise<string | null> {
  if (!sending) return null;
  notes.facebook = FACEBOOK_RAN_OUT;
  return (await getFacebookVideo(kind))?.stream_url ?? null;
}

async function facebookLine(path: StreamPath, notes: ChannelNotes = {}, sending = false): Promise<string | null> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const login = await getFacebookLogin();
  if (!login) return socialLine("facebook", path);
  if (login.expired) return expiredFacebookLine(kind, sending, notes);
  try {
    return await facebookVideoLine(login.token, path, kind, notes);
  } catch (e) {
    notes.facebook = channelNote("facebook", e);
    // Ours, not Facebook's: the caller falls back to the last address.
    if (isDbError(e)) throw e;
    logRelayError(`facebook video ${path}`, e);
    return null;
  }
}

/** The last address given, so a slow Facebook does not stop a sender that is running. */
async function facebookLastLine(path: StreamPath, sending: boolean, notes: ChannelNotes): Promise<string | null> {
  const login = await getFacebookLogin();
  if (!login) return socialLine("facebook", path);
  if (login.expired) return expiredFacebookLine(path === "live" ? "public" : "practice", sending, notes);
  return (await getFacebookVideo(path === "live" ? "public" : "practice"))?.stream_url ?? null;
}

type InstagramRow = {
  live_id: string;
  stream_url: string;
  title: string;
  state: "preview" | "started" | "over" | "manual";
  run_since: number | null;
  updated_at: string;
  healthy_at?: number | null;
  /** When each create that went unanswered was asked, in ms: what it made may show up later. */
  lost_asks?: number[] | null;
};

// A create makes its live within seconds: only one born this close to the asking is taken for ours.
const BORN_EARLY_MS = 5_000;
const BORN_LATE_MS = 20_000;
// How long one that shows up late is looked for.
const STRAY_WATCH_MS = 30 * 60_000;
const lostAsks = (row: InstagramRow) => (row.lost_asks ?? []).filter((at) => Date.now() - at < STRAY_WATCH_MS);

const INSTAGRAM_BY_HAND = "Not made automatically this time. Press Go live on Instagram by hand.";
const INSTAGRAM_NO_ANSWER =
  "The site has no Instagram live. Press Try Instagram again, or save a key and go live by hand.";
// A refusal made nothing, so it is asked again, later each time.
const REFUSED_WAITS = [
  { ms: 15_000, words: "within 30 seconds" },
  { ms: 60_000, words: "in about 1 minute" },
  { ms: 300_000, words: "in about 5 minutes" },
];
const refusedNote = (n: number) =>
  `Instagram would not make a live. The site asks again ${REFUSED_WAITS[n - 1].words}, or press Try Instagram again.`;
/** A refused run holds no live: "refused-<times>" waits its turn, "asking-<times>" was tapped. */
const refusals = (row: InstagramRow) => Number(/^(?:refused|asking)-(\d)$/.exec(row.state === "over" ? row.title : "")?.[1] ?? 0);
const INSTAGRAM_OVER = "Instagram ended this live. For a new one, press Start Instagram again.";
const INSTAGRAM_WAS_PUBLIC = "Instagram made this rehearsal public, so it was stopped.";
const INSTAGRAM_UNSURE = "Could not check that this rehearsal is private, so Instagram was stopped.";
const INSTAGRAM_END_IT = "Instagram made this rehearsal public. End it on Instagram now. Still trying to end it.";
const INSTAGRAM_NOT_STARTED = "Instagram did not start it. Trying again.";
const URGENT_NOTES = [YOUTUBE_ENDED, INSTAGRAM_WAS_PUBLIC, INSTAGRAM_UNSURE, INSTAGRAM_END_IT];

// Every poll reads, so a dark channel shows soon and a live starts as soon as it is ready: both are
// under the relay's poll (5 s at first, then 15 s), so a poll a little early still reads. "over" and "manual" are never read: their updated_at is
// when the camera was last seen.
const INSTAGRAM_STATUS_EVERY_MS = { preview: 4_000, started: 12_000, over: 0, manual: 0 };
const INSTAGRAM_SEEN_EVERY_MS = 60_000;
// Inside the prepare budget: its own tables failing or crawling costs Instagram alone.
const INSTAGRAM_READ_MS = 2500;
// Two polls in a row, 15 s apart and a little late at most.
const HEALTHY_GAP_MS = 25_000;
// In run_since: End or "Start Instagram again" came since, so the next run gets its own live.
const RELEASED = -1;

async function liveLogin() {
  return instagramLiveAccount().catch((e) => {
    throw dbError(e);
  });
}

async function getInstagramRow(kind: SocialKind): Promise<InstagramRow | null> {
  const { data, error } = await supabaseAdmin
    .from("instagram_live_videos")
    .select("live_id, stream_url, title, state, run_since, updated_at, healthy_at, lost_asks")
    .eq("kind", kind)
    .maybeSingle();
  if (error && !isMissingTable(error)) throw dbError(error);
  return data as InstagramRow | null;
}

/** `previous` is the live id being replaced, or null when there is no row yet. */
async function claimInstagramRow(
  kind: SocialKind,
  previous: string | null,
  next: Omit<InstagramRow, "updated_at">,
  { wait = INSTAGRAM_STATUS_EVERY_MS[next.state], run }: { wait?: number; run?: number | null } = {},
): Promise<boolean> {
  const values = { ...next, healthy_at: null, updated_at: fromNow(wait) };
  if (previous === null) {
    const { error } = await supabaseAdmin.from("instagram_live_videos").insert({ kind, ...values });
    if (error?.code === "23505") return false;
    if (error) throw dbError(error);
    return true;
  }
  let write = supabaseAdmin.from("instagram_live_videos").update(values).eq("kind", kind).eq("live_id", previous);
  // Given the run it was made for, an End since then keeps it out.
  if (run === null) write = write.is("run_since", null);
  else if (run !== undefined) write = write.eq("run_since", run);
  const { data, error } = await write.select("kind");
  if (error) throw dbError(error);
  return data.length > 0;
}

/**
 * Lost, the next read learns it again. Given the `run_since` that was read, it writes only over that, so
 * an End or "Start Instagram again" that came meanwhile stands.
 */
async function saveInstagramRow(
  kind: SocialKind,
  row: { live_id: string; run_since?: number | null },
  values: Partial<InstagramRow>,
) {
  let write = supabaseAdmin.from("instagram_live_videos").update(values).eq("kind", kind).eq("live_id", row.live_id);
  if (row.run_since === null) write = write.is("run_since", null);
  else if (row.run_since !== undefined) write = write.eq("run_since", row.run_since);
  const { error } = await write;
  if (error) logRelayError("save instagram live", error.message);
}

/**
 * True when the camera has been away since the row was saved. `run` is when this camera run began,
 * null when not known, which counts as no break: a second live would tell followers twice.
 */
function cameraRestarted(row: InstagramRow, run: number | null) {
  if (run === null) return false;
  return row.run_since === null ? run > Date.parse(row.updated_at) : Number(row.run_since) !== run;
}

const isReleased = (row: InstagramRow) => Number(row.run_since) === RELEASED;

/*
 * A create is saved before Instagram is asked, so one Start never asks twice. Until it answers, the row
 * holds a stand-in id, "new-<try>-<asked at>-<random>", and `updated_at` is how long to wait for it.
 */
const isMaking = (row: InstagramRow) => row.live_id.startsWith("new-");
const makingId = (tries: number, asked: number) => `new-${tries}-${asked}-${Math.random().toString(36).slice(2, 8)}`;
const makingParts = (id: string) => {
  const [, tries, asked] = id.split("-").map(Number);
  return { tries, asked };
};
// Longer than the relay route may run: after this, nothing is still waiting for the answer.
const MAKING_WAIT_MS = 65_000;
// With no answer, the next poll looks for what Instagram may have made.
const LOOK_AFTER_MS = 10_000;
// Instagram's clock and ours.
const CLOCK_SKEW_MS = 15_000;
const MAKING_TRIES = 2;

/** The address of a live the site made and has not seen end. */
const madeAddress = (row: InstagramRow | null) =>
  row && (row.state === "preview" || row.state === "started") && !publicRehearsals.has(row.live_id)
    ? row.stream_url || null
    : null;

// Rehearsals Instagram showed as public: none is fed again, even if that cannot be saved. Per server instance.
const publicRehearsals = new Set<string>();

// Rehearsals whose privacy could not be checked, by live id: how many checks in a row, and when the last was.
type Unsure = { n: number; at: number };
const unsureRehearsals = new Map<string, Unsure>();
// Two looks inside one poll are one check.
const UNSURE_APART_MS = 5000;
const UNSURE_LIMIT = 2;

const isUnsure = (id: string) => (unsureRehearsals.get(id)?.n ?? 0) >= UNSURE_LIMIT;

/**
 * A dark rehearsal costs nothing, so not knowing counts as not private: true from the second check in a
 * row. Also kept with the line, for another server instance.
 */
async function unsureRehearsal(id: string): Promise<boolean> {
  const kept = await within(keptInstagramLine("rehearsal"), Date.now() + INSTAGRAM_LAST_MS).catch(() => null);
  const known = [unsureRehearsals.get(id), kept?.id === id ? kept.unsure : undefined];
  let last: Unsure = { n: 0, at: 0 };
  for (const seen of known) if (seen && seen.n > last.n) last = seen;
  const next = Date.now() - last.at < UNSURE_APART_MS ? last : { n: last.n + 1, at: Date.now() };
  unsureRehearsals.set(id, next);
  if (kept?.id === id) {
    await within(keepInstagramLine("rehearsal", JSON.stringify({ ...kept, unsure: next })), Date.now() + INSTAGRAM_LAST_MS).catch(
      (e) => logRelayError("keep instagram rehearsal", e),
    );
  }
  return next.n >= UNSURE_LIMIT;
}

/** What one poll learns about its Instagram line. */
export type InstagramSeen = {
  /** This poll's report says our Instagram sender is up. */
  healthy?: boolean;
  /** The line to keep, "" for none. Left out when this poll could not tell. */
  line?: string;
  liveId?: string;
  unknown?: boolean;
  /** A public rehearsal was just withheld: the reply must reach the relay. */
  withheld?: boolean;
  /** Instagram still at work after the reply, and what it then has to say. */
  slow?: Promise<ChannelNotes>;
};

const lineColumn = (path: StreamPath) => (path === "live" ? "live_instagram_line" : "rehearsal_instagram_line");

/**
 * The line the last good reply gave. Not in the Instagram tables, so it can still be read while they
 * fail, and by a server instance that never saw them work.
 */
export async function keepInstagramLine(path: StreamPath, line: string) {
  const { error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [lineColumn(path)]: line })
    .eq("id", 1);
  if (error && error.code !== "42703" && error.code !== "PGRST204") throw dbError(error);
}

/** Null when nothing was ever kept, which says nothing. */
async function keptInstagramLine(path: StreamPath): Promise<{ url: string; id?: string; unsure?: Unsure } | null> {
  const column = lineColumn(path);
  const { data, error } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  if (error) throw dbError(error);
  const saved = (data as unknown as Record<string, string | null>)[column];
  if (saved === null || saved === undefined) return null;
  return saved ? (JSON.parse(saved) as { url: string; id?: string; unsure?: Unsure }) : { url: "" };
}

/** The privacy guard without the saved row: the live itself is asked, with whatever login still reads. */
async function rehearsalPrivacy(id: string): Promise<"public" | "private" | "unknown"> {
  if (publicRehearsals.has(id)) return "public";
  try {
    const account = await within(liveLogin(), Date.now() + INSTAGRAM_LAST_MS);
    if (!account) return "unknown";
    const live = await within(readInstagramLive(account.token, id), Date.now() + INSTAGRAM_LAST_MS);
    if (!live.isPublic) {
      unsureRehearsals.delete(id);
      return "private";
    }
    publicRehearsals.add(id);
    await within(endUnused(account.token, id), Date.now() + INSTAGRAM_LAST_MS);
  } catch (e) {
    logRelayError("check instagram rehearsal", e);
  }
  return publicRehearsals.has(id) ? "public" : "unknown";
}

// Why this instance last stopped a rehearsal, until the saved rows read again.
let stoppedBecause = "";

/** True when a rehearsal's address must not be given out, asked while the saved rows cannot say. */
async function withheldRehearsal(id: string, notes?: ChannelNotes): Promise<boolean> {
  const privacy = await rehearsalPrivacy(id);
  if (privacy === "private" || (privacy === "unknown" && !(await unsureRehearsal(id)))) return false;
  stoppedBecause = privacy === "public" ? INSTAGRAM_WAS_PUBLIC : INSTAGRAM_UNSURE;
  if (notes) notes.instagram = stoppedBecause;
  return true;
}

/**
 * Not knowing is never a reason to change what a sender is on, or to hold the other channels back.
 * A running sender gets the line it was last given. Only with nothing kept does the whole reply fail,
 * so the relay keeps its list.
 */
async function unknownInstagram(
  path: StreamPath,
  sending: boolean,
  seen: InstagramSeen,
  notes?: ChannelNotes,
): Promise<string | null> {
  seen.unknown = true;
  if (!sending) {
    // Nothing is read here: the reply must not wait for a database that is failing.
    if (notes && path === "rehearsal" && stoppedBecause) notes.instagram = stoppedBecause;
    return null;
  }
  const kept = await within(keptInstagramLine(path), Date.now() + INSTAGRAM_LAST_MS).catch((e) => {
    logRelayError(`instagram kept line ${path}`, e);
    return null;
  });
  if (!kept) {
    if (path === "rehearsal" && publicRehearsals.size) return null;
    throw new Error("Instagram not known, the relay keeps its list");
  }
  if (path === "rehearsal" && kept.id && (await withheldRehearsal(kept.id, notes))) {
    // Only a live known to be public may empty the list of a reply that cannot be built.
    seen.withheld = publicRehearsals.has(kept.id);
    // Kept while only unsure, so the count goes on and a later clean check brings it back.
    if (publicRehearsals.has(kept.id)) seen.line = JSON.stringify({ url: "", id: kept.id });
    return null;
  }
  return kept.url || null;
}

/**
 * True when the row no longer speaks for this run: released, or the camera came back to a live
 * that never started, or after being away as long as ends a live.
 */
function isNewRun(row: InstagramRow, run: number | null) {
  if (isReleased(row)) return true;
  // One being made is this run's, however the camera has blinked.
  if (isMaking(row)) return false;
  return cameraRestarted(row, run) && (row.state === "preview" || Date.parse(row.updated_at) < run! - DROP_MS);
}

async function seeInstagramRun(kind: SocialKind, row: InstagramRow, run: number | null) {
  const moved = cameraRestarted(row, run);
  if (!moved && Date.now() - Date.parse(row.updated_at) < INSTAGRAM_SEEN_EVERY_MS) return;
  await saveInstagramRow(kind, row, { run_since: run ?? row.run_since, updated_at: fromNow(0) });
}

/** End was pressed. The rows stay: a "manual" one still says to end Instagram by hand. */
async function releaseInstagramRun(kind: SocialKind) {
  const { error } = await supabaseAdmin.from("instagram_live_videos").update({ run_since: RELEASED }).eq("kind", kind);
  if (error && !isMissingTable(error)) logRelayError("release instagram run", error.message);
}

/**
 * "Try Instagram again", after creates with no answer and no key to fall back on: stands in as one
 * unanswered create, so the next poll first ends what Instagram may have made since the camera began,
 * then asks once. A second tap finds nothing to claim.
 */
async function retryInstagram(path: StreamPath) {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [row, { since }] = await Promise.all([getInstagramRow(kind), getStreamStatus(path)]);
  // Refused, and waiting its turn: the next poll asks.
  if (row && refusals(row) && !isNewRun(row, since)) {
    const asking = { title: `asking-${refusals(row)}`, updated_at: fromNow(0) };
    return saveInstagramRow(kind, row, asking);
  }
  // A new run gets its own live without being asked, and a saved key is used instead.
  if (row?.state !== "manual" || isNewRun(row, since) || (await socialLine("instagram", path))) return;
  const lost = makingId(MAKING_TRIES - 1, Number(row.run_since ?? Date.now() - DROP_MS));
  const { updated_at, ...rest } = row;
  await claimInstagramRow(kind, row.live_id, { ...rest, live_id: lost, state: "preview" }, { wait: 0, run: row.run_since });
}

/**
 * "Start Instagram again" and "Try Instagram again": the next relay poll makes one new live for this
 * run. Nothing after End, and nothing unless Instagram ended the last one or never answered.
 */
export async function restartInstagram(path: StreamPath) {
  if (!(await mayStart(path))) return;
  await retryInstagram(path);
  const { error } = await supabaseAdmin
    .from("instagram_live_videos")
    .update({ run_since: RELEASED })
    .eq("kind", path === "live" ? "public" : "practice")
    .eq("state", "over")
    // Not a rehearsal that went public: the next one would too.
    .neq("stream_url", "");
  if (error) throw dbError(error);
}

/** True for one caller per due read. */
async function claimInstagramRead(kind: SocialKind, row: InstagramRow, run: number | null): Promise<boolean> {
  if (Date.parse(row.updated_at) > Date.now() && !cameraRestarted(row, run)) return false;
  const { data, error } = await supabaseAdmin
    .from("instagram_live_videos")
    .update({ updated_at: fromNow(INSTAGRAM_STATUS_EVERY_MS[row.state]) })
    .eq("kind", kind)
    .eq("updated_at", row.updated_at)
    .select("kind");
  if (error) throw dbError(error);
  return data.length > 0;
}

/** Nothing is started once End is pressed or the camera has gone. Not knowing is not yes. */
async function mayStart(path: StreamPath): Promise<boolean> {
  try {
    const room = await getStreamStatus(path);
    return room.unreachable ? !(await endRemembered(path)) : room.live && !room.held;
  } catch (e) {
    logRelayError(`instagram start check ${path}`, e);
    return false;
  }
}

const endUnused = (token: string, id: string) =>
  setInstagramLive(token, id, "ended").catch((e) => logRelayError("end unused instagram live", e));

/** A rehearsal that went public: its address is already gone, and it is ended until that works. */
async function endPublicRehearsal(token: string, row: InstagramRow, notes: ChannelNotes): Promise<{ url: null }> {
  try {
    await setInstagramLive(token, row.live_id, "ended");
  } catch (e) {
    if (!(await isInstagramClosed(token, row.live_id).catch(() => false))) {
      notes.instagram = INSTAGRAM_END_IT;
      logRelayError("end public instagram rehearsal", e);
      return { url: null };
    }
  }
  notes.instagram = INSTAGRAM_WAS_PUBLIC;
  // updated_at stays, so a camera that has since started a new run still gets its own live.
  await saveInstagramRow("practice", row, { state: "over" });
  return { url: null };
}

/** A rehearsal just seen to be public. The address goes first, whoever else has written since: it is never given out again. */
async function stopPublicRehearsal(token: string, row: InstagramRow, notes: ChannelNotes) {
  publicRehearsals.add(row.live_id);
  // A save that fails must not hold back the End: this instance already withholds the address.
  const failed = (e: unknown) => logRelayError("stop public instagram rehearsal", e);
  await saveInstagramRow("practice", { live_id: row.live_id }, { stream_url: "" }).catch(failed);
  return endPublicRehearsal(token, row, notes).catch((e) => {
    failed(e);
    return { url: null };
  });
}

/** Starts the saved live once its video arrives. "replace" when a new one is due. */
async function followInstagramLive(
  account: InstagramLiveAccount,
  path: StreamPath,
  kind: SocialKind,
  row: InstagramRow,
  run: number | null,
  notes: ChannelNotes,
  healthy: boolean,
): Promise<{ url: string | null } | "replace"> {
  const same = { url: row.stream_url };
  // A rehearsal that went public is ended every poll, until that works.
  if (kind === "practice" && (!row.stream_url || publicRehearsals.has(row.live_id))) {
    await saveInstagramRow(kind, { live_id: row.live_id }, { stream_url: "" });
    return endPublicRehearsal(account.token, row, notes);
  }
  // Instagram goes on saying ready after the video has died, so a live is started only while our
  // sender is up, and was up at the poll before too. A report that does not say so starts over.
  const steady = healthy && Date.now() - Number(row.healthy_at ?? 0) <= HEALTHY_GAP_MS;
  if (row.state === "preview" && (healthy || row.healthy_at)) {
    await saveInstagramRow(kind, { live_id: row.live_id }, { healthy_at: healthy ? Date.now() : null });
  }
  // What a poll that does not get an answer gives: a rehearsal not known to be private is not fed.
  const unread = () => (kind === "practice" && isUnsure(row.live_id) ? { url: null } : same);
  try {
    if (!(await claimInstagramRead(kind, row, run))) {
      if (unread() === same) return same;
      notes.instagram = INSTAGRAM_UNSURE;
      return { url: null };
    }
  } catch (e) {
    // Whether a rehearsal is public never waits on a write.
    if (kind !== "practice") throw e;
    logRelayError("claim instagram read", e);
  }
  let live;
  try {
    live = await readInstagramLive(account.token, row.live_id);
  } catch (e) {
    // A dead token at a new run: making one fails too, which settles on the pasted key.
    if ((e as { code?: number }).code === 190 && isNewRun(row, run)) return "replace";
    // "Gone" is also what a lost permission looks like, so it does not take a started live off.
    if (!isInstagramLiveGone(e) || (row.state === "started" && !isNewRun(row, run))) {
      notes.instagram = await unreadNote(path, "instagram", e);
      logRelayError("instagram live status", e);
      if (kind !== "practice") return same;
      // Asked again soon.
      await saveInstagramRow(kind, { live_id: row.live_id }, { updated_at: fromNow(INSTAGRAM_STATUS_EVERY_MS.preview) });
      if (!(await unsureRehearsal(row.live_id))) return same;
      notes.instagram = INSTAGRAM_UNSURE;
      return { url: null };
    }
    live = { status: "EXPIRED", final: true, ready: false, isPublic: false };
  }
  notes.instagram = null;
  unsureRehearsals.delete(row.live_id);
  const restarted = cameraRestarted(row, run);
  const save = (state: InstagramRow["state"], next = INSTAGRAM_STATUS_EVERY_MS[state]) =>
    saveInstagramRow(kind, row, { state, run_since: run ?? row.run_since, updated_at: fromNow(next) });

  if (kind === "practice" && live.isPublic) return stopPublicRehearsal(account.token, row, notes);
  if (live.final) {
    if (isNewRun(row, run)) return "replace";
    // Without knowing whether the camera left, nothing is decided yet.
    if (run === null) return { url: null };
    await save("over");
    notes.instagram = INSTAGRAM_OVER;
    return { url: null };
  }
  if (live.status !== "PREVIEW") {
    if (live.status === "STARTED") notes.instagram = onAir();
    await save("started");
    return same;
  }
  // One left from an earlier run keeps its old title, and comments are not looked for on an old one.
  if (restarted) {
    const stale = Date.parse(row.updated_at) < Date.now() - INSTAGRAM_SETUP_LEAD_MS;
    if (stale || row.title !== ((await getSettings()).title || "Live")) {
      await endUnused(account.token, row.live_id);
      return "replace";
    }
  }
  let state: InstagramRow["state"] = "preview";
  let wentPublic = false;
  if (live.ready && steady && (await mayStart(path))) {
    try {
      await setInstagramLive(account.token, row.live_id, "started");
      state = "started";
      notes.instagram = `${WAIT_MARK}${Date.now()}`;
      // Read straight back, so the page knows now rather than a poll later. Unanswered, the next read says.
      const now = await readInstagramLive(account.token, row.live_id).catch(() => null);
      wentPublic = kind === "practice" && !!now?.isPublic;
      if (now?.status === "STARTED" && !wentPublic) notes.instagram = onAir();
    } catch (e) {
      notes.instagram = INSTAGRAM_NOT_STARTED;
      logRelayError("start instagram live", e);
    }
  }
  // Ended now, not at the next poll, and outside the try above: it did start.
  if (wentPublic) return stopPublicRehearsal(account.token, row, notes);
  // A rehearsal just started is read again soon: going public may only show once it has.
  const justStarted = kind === "practice" && state === "started";
  await save(state, INSTAGRAM_STATUS_EVERY_MS[justStarted ? "preview" : state]);
  return same;
}

/** A create with no answer may have made a live: ended if it is there and still unstarted. */
function endLostLives(account: InstagramLiveAccount, kind: SocialKind, row: InstagramRow) {
  return endUnstarted(account, kind, [makingParts(row.live_id).asked]);
}

/** The same, for one that shows up after the site has moved on. Run after each relay reply. */
export async function endStrayLives(path: StreamPath) {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const row = await getInstagramRow(kind);
  if (!row || !lostAsks(row).length || isMaking(row)) return;
  // One being made for the other audience has no id to be spared by yet.
  const other = await getInstagramRow(kind === "public" ? "practice" : "public");
  if (other && isMaking(other)) return;
  const account = await liveLogin();
  if (account) await endUnstarted(account, kind, lostAsks(row), row.live_id);
}

async function endUnstarted(account: InstagramLiveAccount, kind: SocialKind, asks: number[], keep?: string) {
  const other = await getInstagramRow(kind === "public" ? "practice" : "public");
  const setups = await listUnifiedLiveSetups(account, AbortSignal.timeout(PLATFORM_TIMEOUT_MS));
  for (const asked of asks) {
    const unstarted: string[] = [];
    for (const { id, timestamp } of setups) {
      const born = Date.parse(timestamp);
      if (id === keep || id === other?.live_id) continue;
      if (!(born >= asked - BORN_EARLY_MS && born <= asked + BORN_LATE_MS)) continue;
      // Not a started one: that was never ours, as ours was never heard of.
      if ((await readInstagramLive(account.token, id)).status === "PREVIEW") unstarted.push(id);
    }
    // One asking makes one live. Of two, one was made by hand, and which cannot be told: both stay.
    if (unstarted.length === 1) await setInstagramLive(account.token, unstarted[0], "ended");
  }
}

/** The answer never came: a lost reply, or a server stopped midway. */
async function recoverInstagramLive(
  account: InstagramLiveAccount,
  path: StreamPath,
  kind: SocialKind,
  row: InstagramRow,
  run: number | null,
  notes: ChannelNotes,
  sending: boolean,
  seen: InstagramSeen,
): Promise<string | null> {
  const { tries, asked } = makingParts(row.live_id);
  const mine = { ...row, live_id: makingId(tries, asked) };
  // One poll looks. The new id also shuts out an answer that still comes.
  const { updated_at, ...next } = mine;
  // Given the run, an End since the row was read keeps it out.
  const lost = { ...next, lost_asks: [...lostAsks(row), asked] };
  if (!(await claimInstagramRow(kind, row.live_id, lost, { wait: MAKING_WAIT_MS, run: row.run_since }))) return null;
  const pasted = await socialLine("instagram", path);
  try {
    await endLostLives(account, kind, mine);
  } catch (e) {
    notes.instagram = channelNote("instagram", e);
    logRelayError(`instagram lost live ${path}`, e);
    // Nothing more is made until what may be there has been looked for.
    if (!pasted) {
      await saveInstagramRow(kind, { live_id: mine.live_id }, { updated_at: fromNow(LOOK_AFTER_MS) });
      return null;
    }
  }
  // Long after the last try, the camera is on a new run with its own tries.
  const later = run !== null && cameraRestarted(row, run) && Date.parse(updated_at) < run - DROP_MS;
  return makeInstagramLive(account, path, kind, mine, run, notes, sending, seen, later ? 0 : tries);
}

/** Makes a live for this camera run, or settles on the pasted key for it. */
async function makeInstagramLive(
  account: InstagramLiveAccount,
  path: StreamPath,
  kind: SocialKind,
  row: InstagramRow | null,
  run: number | null,
  notes: ChannelNotes,
  sending: boolean,
  seen: InstagramSeen,
  /** Creates this run has had no answer to. */
  tries = 0,
): Promise<string | null> {
  const pasted = await socialLine("instagram", path);
  // Nothing is made while it could not be saved: a write that changes nothing goes first.
  const probe = await supabaseAdmin.from("instagram_live_videos").update({ kind }).eq("kind", kind);
  if (probe.error) {
    if (isMissingTable(probe.error)) return pasted;
    throw dbError(probe.error);
  }
  const previous = row?.live_id ?? null;
  const none = { live_id: "", stream_url: "", title: "", run_since: run };
  const winner = async () => (await getInstagramRow(kind))?.stream_url || null;
  // Saved first, so the pasted address is never given for a run that could still get its own live.
  const byHand = async () => {
    notes.instagram = pasted ? INSTAGRAM_BY_HAND : INSTAGRAM_NO_ANSWER;
    const claimed = await claimInstagramRow(kind, previous, { ...none, state: "manual" }).catch((e) => {
      logRelayError(`instagram by hand ${path}`, e);
      return true;
    });
    return claimed ? pasted : winner();
  };
  // A sender is up and the site made nothing for it: it is on the pasted key, and stays there.
  const onPasted = sending && !(row && (isReleased(row) || row.state === "preview" || row.state === "started"));
  if (pasted && onPasted) return byHand();
  // Saved after this run began: the owner may already be live by hand.
  if (pasted && run !== null && account.savedAt > run && !(row && isReleased(row))) return byHand();
  // An earlier run's choice of the pasted key is not this run's.
  if (row?.state === "manual") await saveInstagramRow(kind, row, { state: "over" });

  // No answer twice: a third would be no different.
  if (pasted ? tries > 0 : tries >= MAKING_TRIES) return byHand();

  let title = "";
  try {
    // A failed read settles the run on the pasted key too, so it never switches later.
    title = (await getSettings()).title || "Live";
  } catch (e) {
    logRelayError(`instagram title ${path}`, e);
    if (pasted) return byHand();
    notes.instagram = channelNote("instagram", e);
    return null;
  }

  // Saved before asking: later polls wait for this answer instead of asking again.
  const attempt = makingId(tries + 1, Date.now());
  const making = { live_id: attempt, stream_url: "", title, state: "preview" as const, run_since: run };
  if (!(await claimInstagramRow(kind, previous, making, { wait: MAKING_WAIT_MS }))) return winner();
  notes.instagram = null;

  let video: Awaited<ReturnType<typeof createInstagramLive>> | undefined;
  let wasPublic = false;
  try {
    video = await createInstagramLive(account, title, kind === "practice");
    if (kind === "practice") {
      wasPublic = (await readInstagramLive(account.token, video.id)).isPublic;
      if (wasPublic) {
        publicRehearsals.add(video.id);
        throw new Error("Instagram made the rehearsal public");
      }
    }
  } catch (e) {
    if (video) await endUnused(account.token, video.id);
    else await noteInstagramRefused(e);
    logRelayError(`instagram live ${path}`, e);
    const { status = 0 } = e as { status?: number };
    // A refusal made nothing. Anything else may have, or will fail the same way again.
    const refused = !video && status >= 400 && status < 500;
    if (pasted && (video || refused)) {
      // Not over an End that came meanwhile.
      const claimed = await claimInstagramRow(kind, attempt, { ...none, state: "manual" }, { run });
      if (!claimed) return winner();
      notes.instagram = INSTAGRAM_BY_HAND;
      return pasted;
    }
    if (wasPublic) {
      // Another would come out public too, so none more this run.
      notes.instagram = INSTAGRAM_WAS_PUBLIC;
      await claimInstagramRow(kind, attempt, { ...none, state: "over" }, { run });
    } else if (refused) {
      const n = Math.min((row && !isNewRun(row, run) ? refusals(row) : 0) + 1, REFUSED_WAITS.length);
      const note = channelNote("instagram", e);
      // A dead token keeps its own words: they say what to do.
      notes.instagram = note === NOTES.instagram.auth ? note : refusedNote(n);
      const waiting = { ...none, state: "over" as const, title: `refused-${n}` };
      // Counted from the asking, and under by a little, so the poll that is due is not early.
      const wait = REFUSED_WAITS[n - 1].ms - 3000 - (Date.now() - makingParts(attempt).asked);
      await claimInstagramRow(kind, attempt, waiting, { wait, run });
    } else {
      await saveInstagramRow(kind, { live_id: attempt }, { updated_at: fromNow(LOOK_AFTER_MS) });
    }
    return null;
  }

  const made = { live_id: video.id, stream_url: video.streamUrl, title, state: "preview" as const, run_since: run };
  let claimed: boolean;
  try {
    claimed = await claimInstagramRow(kind, attempt, made, { run });
  } catch (e) {
    // Ended, unless the row reads and holds it after all.
    const held = await getInstagramRow(kind).then((r) => r?.live_id === video.id, () => false);
    if (!held) await endUnused(account.token, video.id);
    throw e;
  }
  if (!claimed) {
    // End came while Instagram was answering: it never starts.
    await endUnused(account.token, video.id);
    // Named, so End can see for itself that it is over.
    await saveInstagramRow(kind, { live_id: attempt }, { live_id: video.id, state: "over" });
    return winner();
  }
  notes.instagram = null;
  seen.liveId = video.id;
  // Written only to lift a refusal: the reply does not wait on a write it has no use for.
  if (account.refused) await noteInstagramRefused(null);
  return video.streamUrl;
}

/** The token and the saved live, or a failure after `ms`. */
function instagramSaved(kind: SocialKind, ms: number) {
  const read = async () => {
    // The row is read with or without a token: a live already made keeps its address.
    const [account, row] = await Promise.all([liveLogin(), getInstagramRow(kind)]);
    return { account, row };
  };
  return within(read(), Date.now() + ms);
}

const pastedInstagramLine = (path: StreamPath, sending: boolean, seen: InstagramSeen) =>
  socialLine("instagram", path).catch((e) => {
    logRelayError(`instagram key ${path}`, e);
    return unknownInstagram(path, sending, seen);
  });

/**
 * Never fails over Instagram's own tables unless the relay has an Instagram sender to protect:
 * the other channels must still be sent.
 */
async function instagramLine(
  path: StreamPath,
  notes: ChannelNotes,
  sending: boolean,
  seen: InstagramSeen,
): Promise<string | null> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  let saved: Awaited<ReturnType<typeof instagramSaved>>;
  try {
    saved = await instagramSaved(kind, INSTAGRAM_READ_MS);
  } catch (e) {
    notes.instagram = channelNote("instagram", e);
    logRelayError(`instagram saved ${path}`, e);
    return unknownInstagram(path, sending, seen, notes);
  }
  const { account, row } = saved;
  if (path === "rehearsal") stoppedBecause = "";
  let run: number | null = null;
  try {
    if (!account) {
      // The token was removed under a live: it keeps its address, as long as it was seen lately.
      const made = madeAddress(row);
      if (made && Date.parse(row!.updated_at) > Date.now() - DROP_MS) {
        run = (await getStreamStatus(path)).since;
        if (!isNewRun(row!, run)) {
          await seeInstagramRun(kind, row!, run);
          seen.liveId = row!.live_id;
          if (path === "rehearsal" && (await unsureRehearsal(row!.live_id))) {
            notes.instagram = INSTAGRAM_UNSURE;
            seen.unknown = true;
            return null;
          }
          return made;
        }
      }
      return await pastedInstagramLine(path, sending, seen);
    }
    run = (await getStreamStatus(path)).since;
    if (row && refusals(row) && !isNewRun(row, run)) {
      // A key saved meanwhile is not made to wait.
      if (Date.parse(row.updated_at) > Date.now() && !(await socialLine("instagram", path))) return null;
    } else if (row && (row.state === "manual" || row.state === "over") && !isNewRun(row, run)) {
      await seeInstagramRun(kind, row, run);
      if (row.state === "manual") {
        const line = await pastedInstagramLine(path, sending, seen);
        notes.instagram = line ? INSTAGRAM_BY_HAND : INSTAGRAM_NO_ANSWER;
        return line;
      }
      notes.instagram = row.stream_url ? INSTAGRAM_OVER : INSTAGRAM_WAS_PUBLIC;
      return null;
    }
    if (row && isMaking(row) && !isReleased(row)) {
      if (Date.parse(row.updated_at) > Date.now()) return null;
      return await recoverInstagramLive(account, path, kind, row, run, notes, sending, seen);
    }
    if (row && !isMaking(row) && (row.state === "preview" || row.state === "started")) {
      const followed = await followInstagramLive(account, path, kind, row, run, notes, !!seen.healthy);
      if (followed !== "replace") {
        seen.liveId = row.live_id;
        const unsure = path === "rehearsal" && isUnsure(row.live_id);
        seen.withheld = !followed.url && publicRehearsals.has(row.live_id);
        // The kept line holds the count, so this poll does not write over it.
        if (unsure) seen.unknown = true;
        return followed.url;
      }
    }
    return await makeInstagramLive(account, path, kind, row, run, notes, sending, seen);
  } catch (e) {
    notes.instagram = channelNote("instagram", e);
    logRelayError(`instagram live ${path}`, e);
    // Mid-run the live keeps its address.
    const made = madeAddress(row);
    if (!made || isNewRun(row!, run)) return unknownInstagram(path, sending, seen, notes);
    seen.liveId = row!.live_id;
    if (path === "rehearsal" && isUnsure(row!.live_id)) {
      seen.unknown = true;
      return null;
    }
    return made;
  }
}

// Has to fit the latency of a slow database, inside what the last addresses get.
const INSTAGRAM_LAST_MS = 450;

/** The last address given, from what can be read at once. */
async function instagramLastLine(path: StreamPath, sending: boolean, seen: InstagramSeen): Promise<string | null> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [saved, room] = await Promise.all([
    instagramSaved(kind, INSTAGRAM_LAST_MS).catch((e) => {
      logRelayError(`instagram saved ${path}`, e);
      return null;
    }),
    within(getStreamStatus(path), Date.now() + INSTAGRAM_LAST_MS).catch(() => null),
  ]);
  if (!saved) return unknownInstagram(path, sending, seen);
  const { account, row } = saved;
  if (row && !isNewRun(row, room?.since ?? null)) {
    if (path === "rehearsal" && publicRehearsals.has(row.live_id)) seen.withheld = true;
    if (row.state === "manual") return pastedInstagramLine(path, sending, seen);
    // Instagram ended it: nothing to send to, and that is known.
    if (row.state === "over" && account) return null;
    const made = madeAddress(row);
    if (made && (account || Date.parse(row.updated_at) > Date.now() - DROP_MS)) {
      seen.liveId = row.live_id;
      if (path === "rehearsal" && isUnsure(row.live_id)) {
        seen.unknown = true;
        return null;
      }
      return made;
    }
  }
  // A live may be being made.
  return account ? unknownInstagram(path, sending, seen) : pastedInstagramLine(path, sending, seen);
}

// End and the admin page never wait long on the Instagram tables.
const INSTAGRAM_END_READ_MS = 2000;
const INSTAGRAM_PAGE_READ_MS = 1500;
const soon = <T>(work: Promise<T>, ms: number) => within(work, Date.now() + ms);

/** `false`: a pasted key stood in, so nothing here can close it or call it closed. */
async function endInstagram(path: StreamPath): Promise<string | boolean | void> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [, account, row] = await Promise.all([
    soon(releaseInstagramRun(kind), INSTAGRAM_END_READ_MS).catch((e) => logRelayError("release instagram run", e)),
    soon(liveLogin(), INSTAGRAM_END_READ_MS),
    soon(getInstagramRow(kind), INSTAGRAM_END_READ_MS),
  ]);
  if (!account) {
    // Made here and seen lately, with nothing left to end it with: End says so.
    if (row && madeAddress(row) && Date.parse(row.updated_at) > Date.now() - DROP_MS) {
      throw new Error("no token to end the instagram live with");
    }
    // A pasted key: the page says to end it by hand.
    return;
  }
  if (row?.state === "manual") return false;
  if (!row?.live_id) return true;
  if (isMaking(row)) {
    // Its answer finds the run released, and ends it.
    if (Date.parse(row.updated_at) > Date.now()) {
      return "Instagram was still making the live. It will not start, and is ended when it arrives.";
    }
    await endLostLives(account, kind, row);
    await soon(
      saveInstagramRow(kind, { live_id: row.live_id }, { live_id: "", state: "over", run_since: RELEASED }),
      INSTAGRAM_END_READ_MS,
    );
    return true;
  }
  let closed = await isInstagramClosed(account.token, row.live_id);
  if (!closed) {
    let refused: unknown;
    try {
      await setInstagramLive(account.token, row.live_id, "ended");
    } catch (e) {
      refused = e;
    }
    closed = await closesSoon(account.token, row.live_id);
    if (!closed && refused) throw refused;
  }
  // Released again, in case a poll that was on its way saved over it. Lost, it is only asked about again.
  await soon(
    saveInstagramRow(kind, { live_id: row.live_id }, { state: "over", run_since: RELEASED }),
    INSTAGRAM_END_READ_MS,
  ).catch((e) => logRelayError("save instagram live", e));
  // Not yet read as over: the page says so, and asks again.
  return closed || undefined;
}

/** Instagram reads a live as over a few seconds after ending it. */
async function closesSoon(token: string, liveId: string): Promise<boolean> {
  for (let look = 0; look < 6; look++) {
    if (look) await new Promise((resolve) => setTimeout(resolve, 1000));
    if (await isInstagramClosed(token, liveId)) return true;
  }
  return false;
}

/** Throws when Instagram cannot find it: that is not proof it ended. */
async function isInstagramClosed(token: string, liveId: string): Promise<boolean> {
  return (await readInstagramLive(token, liveId)).final;
}

// Clocks differ a little between each platform and the chat server.
const CHAT_CLOCK_SLACK_MS = 30_000;

/**
 * Oldest comment time that belongs to the stream on this path, or null when none is to be taken.
 * After a drop that is from when the camera stopped. `whileAway`: taken while it is still away, too.
 */
async function chatCutoff(path: StreamPath, whileAway = false, mustReach = false): Promise<number | null> {
  const { live, since, endedAt, held, unreachable } = await getStreamStatus(path);
  if (unreachable && mustReach) throw new Error("chat server unreachable");
  if (!live && !(whileAway && !held)) return null;
  const back = live ? since : Date.now();
  // A stop this recent is a drop, and the same show, unless a saved End speaks for it. One that
  // cannot be read counts as one: a drop's comments are lost before any from after an End get in.
  if (endedAt !== null && back !== null && back - endedAt < DROP_MS) {
    const ended = await coveringEnd(path, endedAt).then(
      (made) => made !== null,
      (e) => (logRelayError(`end read ${path}`, e), true),
    );
    if (!ended) return endedAt - CHAT_CLOCK_SLACK_MS;
  }
  return live ? (since ?? 0) - CHAT_CLOCK_SLACK_MS : null;
}

// How long a stream attempt holds the next one off: longer than one stream and its reconnect.
const FACEBOOK_STREAM_HOLD_MS = 65_000;
// The next attempt may start once this much of the hold is left, so they are 45 seconds apart.
const FACEBOOK_STREAM_EARLY_MS = 20_000;
const FACEBOOK_STREAM_MS = 50_000;
// The relay opens the next stream 5 seconds after our answer, and Meta does not replay what was said
// between two. So a stream that talks is read on for 8 seconds, about 3 past the next one's opening.
// The route ends at 60 s.
const FACEBOOK_STREAM_OVERLAP_MS = 8_000;
// Meta does not say whether it allows two streams of one video. After a second one fails, none is tried
// for this long: comments said between two then come from the status read.
const FACEBOOK_SINGLE_MS = 30 * 60_000;
// The relay asks every 5 seconds; Instagram is read every third time.
const INSTAGRAM_COMMENTS_EVERY_MS = 14_000;
// Past the longest usual wait between two reads of any platform.
const COMMENT_READ_FRESH_MS = 150_000;
const META_BACKOFF_MS = 5 * 60_000;
// Rate limits, then a token Meta no longer accepts.
const META_BACKOFF_CODES = new Set([4, 17, 32, 613, 80001, 80002, 190]);

const fromNow = (delay: number) => new Date(Date.now() + delay).toISOString();

function isMetaBackoff(error: unknown) {
  const { code, status } = error as { code?: number; status?: number };
  return status === 429 || META_BACKOFF_CODES.has(code ?? 0);
}

type CommentTable = "facebook_live_videos" | "instagram_account" | "instagram_live_account";
type RowKey = { column: string; value: string | number };

async function backOffComments(table: CommentTable, key: RowKey) {
  const { error } = await supabaseAdmin
    .from(table)
    .update({ comments_next_at: fromNow(META_BACKOFF_MS) })
    .eq(key.column, key.value);
  if (error) logRelayError("comment backoff", error.message);
}

/** Runs `read` when the row's next read is due, and waits longer after a limit or token error. */
async function onCommentSchedule<Row>(
  table: CommentTable,
  key: RowKey,
  every: number,
  columns: string,
  read: (row: Row) => Promise<ChatRead>,
): Promise<ChatRead> {
  const { data, error } = await supabaseAdmin
    .from(table)
    .update({ comments_next_at: fromNow(every) })
    .eq(key.column, key.value)
    .or(`comments_next_at.is.null,comments_next_at.lte.${fromNow(0)}`)
    .select(columns);
  if (error) throw error;
  if (data.length === 0) {
    const next = await supabaseAdmin.from(table).select("comments_next_at").eq(key.column, key.value).maybeSingle();
    if (next.error) throw next.error;
    if (!next.data) return "down";
    // Further off than any usual turn: waiting out a limit or a refused token.
    return Date.parse(next.data.comments_next_at ?? "") - Date.now() > FACEBOOK_STREAM_HOLD_MS ? "down" : null;
  }
  try {
    return await read(data[0] as Row);
  } catch (e) {
    if (isMetaBackoff(e)) await backOffComments(table, key);
    throw e;
  }
}

// When a read gives a full page that does not reach back to the last comment the chat server took,
// older pages are asked for: a few a read, out of the hour's spare calls.
const FACEBOOK_PAGES_A_READ = 3;
// How far back a server instance that has taken none of a video's comments reads.
const FACEBOOK_REACH_MS = 3 * 60_000;
type Unread = { older: string; to: number };
// Per server instance: the newest comment taken of each video, and where a read stopped short.
const facebookTaken = new Map<string, { ts: number; gap?: Unread }>();

/** The newest page, with older ones until the last comment taken. Oldest first. `keep` once they are in. */
async function sinceLastRead(
  newest: ChatMessage[],
  video: { token: string; id: string; older: string | null },
  cutoff: number,
) {
  const last = facebookTaken.get(video.id);
  const asked = Date.now();
  let pages = FACEBOOK_PAGES_A_READ;
  const walk = async (from: ChatMessage[], cursor: string | null, to: number) => {
    let found = from;
    let older = cursor;
    const short = () => !found.length || found[0].ts > to;
    try {
      while (older && short() && pages && spareCall()) {
        pages--;
        const page = await readOlderComments(video.token, video.id, older);
        found = [...page.comments, ...found];
        older = page.older;
      }
    } catch (e) {
      logRelayError("older facebook comments", e);
    }
    return { found, gap: older && short() ? { older, to } : undefined };
  };
  // Meta may show a comment a little after its time.
  const head = await walk(newest, video.older, Math.max(cutoff, (last?.ts ?? asked - FACEBOOK_REACH_MS) - 10_000));
  let all = head.found;
  let gap: Unread | undefined = head.gap;
  if (last?.gap && gap) gap.to = Math.min(gap.to, last.gap.to);
  else if (last?.gap) {
    const tail = await walk([], last.gap.older, Math.max(cutoff, last.gap.to));
    all = [...tail.found, ...all];
    gap = tail.gap;
  }
  const ts = newest.at(-1)?.ts ?? last?.ts ?? asked;
  return { all, keep: () => void facebookTaken.set(video.id, { ts, gap }) };
}

/** What the status read brought, so reading comments costs no call of its own, unless there is more. */
export async function saveFacebookComments(
  path: StreamPath,
  comments: ChatMessage[] | null | undefined,
  since: number | null,
  video: { token: string; id: string; older: string | null },
) {
  try {
    // A video left over from an earlier stream must not replay its comments.
    // With the start unknown, none is read, and how far was read stays where it was.
    if (comments && since !== null) {
      const cutoff = Math.min(since - CHAT_CLOCK_SLACK_MS, (await chatCutoff(path)) ?? Infinity);
      const read = await sinceLastRead(comments, video, cutoff);
      const all = read.all.filter((comment) => comment.ts >= cutoff);
      // The chat server takes at most 200 at a time.
      for (let i = 0; i < all.length; i += 100) await ingest(path, "facebook", all.slice(i, i + 100));
      read.keep();
    }
    // Not asked for says nothing: a warning stays until comments are really read.
    if (comments !== undefined) await noteReader(path, "facebook", !comments);
  } catch (e) {
    logRelayError(`facebook chat ${path}`, e);
    await noteReader(path, "facebook", true);
  }
}

/** Asks Facebook nothing: the status read brings the comments. Says when Facebook is being waited out. */
export async function syncFacebookChat(path: StreamPath): Promise<ChatRead> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [login, cutoff] = await Promise.all([getFacebookLogin(), chatCutoff(path)]);
  if (!login || login.expired || cutoff === null) return null;
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .select("comments_next_at")
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw error;
  if (!data) return "down";
  // Further off than any usual turn: waiting out a limit or a refused token.
  return Date.parse(data.comments_next_at ?? "") - Date.now() > FACEBOOK_STREAM_HOLD_MS ? "down" : null;
}

// Seconds the relay waits before opening the next stream.
const STREAM_AGAIN = 0;
const STREAM_IDLE = 30;
const STREAM_FAILED = 120;

/** Where Facebook comments for this path go now, or null when none should be read. */
async function facebookChatTarget(path: StreamPath) {
  const [disabled, login, cutoff] = await Promise.all([
    getDisabledChannels(),
    getFacebookLogin(),
    chatCutoff(path),
  ]);
  if (disabled.has("facebook") || !login || login.expired || cutoff === null) return null;
  return { token: login.token, cutoff };
}

/**
 * Passes Meta's pushed comments to the chat until the time limit or the caller leaves.
 * Returns the seconds to wait before calling again, which can be before the stream closes.
 */
export async function streamFacebookChat(
  path: StreamPath,
  caller: AbortSignal,
  limitMs = FACEBOOK_STREAM_MS,
): Promise<number> {
  const turn = AbortSignal.timeout(limitMs);
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const key = { column: "kind", value: kind };
  const target = await facebookChatTarget(path);
  if (!target) return STREAM_IDLE;
  // Whether the stream before this one may still be open.
  const before = await supabaseAdmin.from("facebook_live_videos").select("comments_next_at").eq("kind", kind).maybeSingle();
  if (before.error) throw before.error;
  const second =
    Date.parse(before.data?.comments_next_at ?? "") - Date.now() >
    FACEBOOK_STREAM_HOLD_MS - FACEBOOK_STREAM_MS - FACEBOOK_STREAM_OVERLAP_MS;
  // Claimed before calling Meta: a relay that restarts over and over cannot open streams faster.
  const claim = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ comments_next_at: fromNow(FACEBOOK_STREAM_HOLD_MS) })
    .eq("kind", kind)
    .or(`comments_next_at.is.null,comments_next_at.lte.${fromNow(FACEBOOK_STREAM_EARLY_MS)}`)
    .select("*");
  if (claim.error) throw claim.error;
  const row = claim.data[0];
  // Facebook would not make the replacement: there is no live video to hear.
  if (row?.refused) return STREAM_IDLE;
  if (!row) {
    const { data, error } = await supabaseAdmin
      .from("facebook_live_videos")
      .select("comments_next_at")
      .eq("kind", kind)
      .maybeSingle();
    if (error) throw error;
    if (!data) return STREAM_IDLE;
    const left = Date.parse(data.comments_next_at ?? "") - Date.now() || 0;
    // Only a backoff reaches further than a hold, and it is waited out in full.
    const wait = left > FACEBOOK_STREAM_HOLD_MS ? left : left - FACEBOOK_STREAM_EARLY_MS;
    return Math.max(1, Math.ceil(wait / 1000));
  }

  const single = Date.parse(row.comments_single_until ?? "") > Date.now();
  const deadline = AbortSignal.timeout(limitMs + (single ? 0 : FACEBOOK_STREAM_OVERLAP_MS));
  const stop = new AbortController();
  const fail = async (e: unknown) => {
    logRelayError(`facebook comment stream ${path}`, e);
    if (!isMetaBackoff(e)) {
      // When it failed, for the early reads. Before 026 there is no column, and nothing is noted.
      if (row.stream_failed_at !== undefined) {
        // Hearing nothing, soon after another failed, is no passing outage: read for at once.
        const again = !heard && Date.now() - Date.parse(row.stream_failed_at) < STREAM_FAILED * 1000 + 15_000;
        const noted = await supabaseAdmin
          .from("facebook_live_videos")
          .update({ stream_failed_at: fromNow(again ? -FACEBOOK_CONFIRM_MS : 0) })
          .eq("kind", kind);
        if (noted.error) logRelayError("facebook stream failure note", noted.error.message);
      }
      return STREAM_FAILED;
    }
    await backOffComments("facebook_live_videos", key);
    return META_BACKOFF_MS / 1000;
  };

  let waiting: ChatMessage[] = [];
  let sending: Promise<void> | null = null;
  // Comments that arrive while one batch is being sent go together in the next.
  const send = async () => {
    while (waiting.length && !stop.signal.aborted) {
      const batch = waiting;
      waiting = [];
      try {
        // Asked again, because the stream or the channel may have been turned off since.
        const now = await facebookChatTarget(path);
        if (!now) stop.abort();
        else await ingest(path, "facebook", batch.filter((comment) => comment.ts >= now.cutoff));
      } catch (e) {
        logRelayError(`facebook chat ${path}`, e);
      }
    }
    sending = null;
  };

  let heard = false;
  // At the time limit a stream that talks has the next one asked for. A silent one is closed.
  const silent = new AbortController();
  const answered = new Promise<number>((answer) => {
    turn.addEventListener("abort", () => (heard ? answer(STREAM_AGAIN) : silent.abort()), { once: true });
  });
  const read = async () => {
    try {
      const signal = AbortSignal.any([caller, deadline, silent.signal, stop.signal]);
      const events = await openLiveComments(target.token, row.live_video_id, signal);
      for await (const messages of events) {
        if (!heard) await noteReader(path, "facebook", false);
        heard = true;
        if (!messages.length) continue;
        waiting.push(...messages);
        sending ??= send();
      }
      throw new Error("comment stream ended early");
    } catch (e) {
      if (caller.aborted || stop.signal.aborted) return STREAM_IDLE;
      // Our own time limit, on a stream that was talking.
      if (deadline.aborted && heard) return STREAM_AGAIN;
      if (second && !heard && !isMetaBackoff(e)) {
        // Asked again once the other has closed. Before 026 there is nowhere to note it: the usual wait.
        const noted = await supabaseAdmin
          .from("facebook_live_videos")
          .update({ comments_single_until: fromNow(FACEBOOK_SINGLE_MS), comments_next_at: fromNow(0) })
          .eq("kind", kind);
        if (!noted.error) {
          logRelayError(`second facebook comment stream ${path}`, e);
          return STREAM_AGAIN;
        }
      }
      return await fail(silent.signal.aborted ? new Error("comment stream sent nothing") : e);
    } finally {
      await sending;
    }
  };
  const closed = read();
  // Read on after the answer.
  after(() => closed.catch((e) => logRelayError(`facebook comment stream ${path}`, e)));
  return Promise.race([answered, closed]);
}

// How long before the stream an Instagram live may have been set up and still be this one.
const INSTAGRAM_SETUP_LEAD_MS = 30 * 60_000;

// With two logins to try, both have to fit inside the chat route's 15 seconds.
const INSTAGRAM_LOGIN_TIMEOUT_MS = 6000;

type InstagramReader = {
  list: (signal: AbortSignal) => Promise<LiveSetup[]>;
  comments: (liveId: string, signal: AbortSignal) => Promise<ChatMessage[]>;
};

type InstagramSchedule = { comments_media: string | null; comments_primary_next_at?: string | null };

// Beside the webhook, which Meta may not send without Advanced Access. The chat server drops the double.
// Read with the live token when one is saved. The comment token is the backup, to be removed.
export async function syncInstagramChat(path: StreamPath): Promise<ChatRead> {
  const primary = await instagramLiveAccount().catch((e) => {
    logRelayError("instagram live token", e);
    return null;
  });
  const account = await instagramAccount().catch((e) => {
    if (!primary) throw e;
    logRelayError("instagram comment token", e);
    return null;
  });
  const older = account && !(Date.parse(account.expires_at) <= Date.now()) ? account : null;
  if (!primary && !older) return null;
  const cutoff = await chatCutoff(path);
  if (cutoff === null) return null;
  const table = primary ? "instagram_live_account" : "instagram_account";
  return onCommentSchedule<InstagramSchedule>(
    table,
    { column: "id", value: 1 },
    INSTAGRAM_COMMENTS_EVERY_MS,
    primary ? "comments_media, comments_primary_next_at" : "comments_media",
    async (row) => {
      // The live the site started, when there is one. Otherwise the newest, as for one started by hand.
      // Only one that speaks for this run: after End, or from an earlier run, it may be long over.
      let made = await getInstagramRow(path === "live" ? "public" : "practice").catch((e) => {
        logRelayError(`instagram live row ${path}`, e);
        return null;
      });
      // A live that is over stays in the list, and its comments must not stand for one started by hand.
      let spent: string | null = null;
      if (made && (made.state === "over" || isNewRun(made, (await getStreamStatus(path)).since))) {
        spent = made.live_id;
        made = null;
      }
      const read = async (reader: InstagramReader, timeoutMs: number) => {
        const signal = AbortSignal.timeout(timeoutMs);
        if (made?.state === "started") return reader.comments(made.live_id, signal);
        const setups = (await reader.list(signal)).filter((setup) => setup.id !== spent);
        // Only the newest setup counts: anything older is an earlier or abandoned one.
        const newest = setups.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
        if (!newest) return [];
        const pick = `${path}:${newest.id}`;
        // A reconnect restarts the stream's clock, so a setup already followed stays good.
        if (row.comments_media !== pick) {
          const earliest = cutoff + CHAT_CLOCK_SLACK_MS - INSTAGRAM_SETUP_LEAD_MS;
          if (!(Date.parse(newest.timestamp) >= earliest)) return [];
          const saved = await supabaseAdmin.from(table).update({ comments_media: pick }).eq("id", 1);
          if (saved.error) throw saved.error;
        }
        return reader.comments(newest.id, signal);
      };
      // Null while the live token works. Otherwise when to try it again.
      const retryPrimary = async (at: string | null) => {
        const saved = await supabaseAdmin
          .from("instagram_live_account")
          .update({ comments_primary_next_at: at })
          .eq("id", 1);
        if (saved.error) logRelayError("instagram comment login", saved.error.message);
      };

      let comments: ChatMessage[] | undefined;
      const paused = Date.parse(row.comments_primary_next_at ?? "") > Date.now();
      if (primary && !paused) {
        try {
          comments = await read(
            {
              list: (signal) => listUnifiedLiveSetups(primary, signal),
              comments: (id, signal) => listUnifiedComments(primary.token, id, signal),
            },
            older ? INSTAGRAM_LOGIN_TIMEOUT_MS : CHAT_TIMEOUT_MS,
          );
          if (row.comments_primary_next_at) await retryPrimary(null);
        } catch (e) {
          await retryPrimary(fromNow(isMetaBackoff(e) ? META_BACKOFF_MS : 0));
          if (!older) throw e;
          logRelayError(`instagram chat ${path}, using the comment token`, e);
        }
      }
      // A live started by hand can be missing from the live token's list, so an empty answer is asked twice.
      if (older && (!comments || (!comments.length && made?.state !== "started"))) {
        try {
          comments = await read(
            {
              list: (signal) => listLiveSetups(older.access_token, signal),
              comments: (id, signal) => listLiveMediaComments(older.access_token, id, signal),
            },
            primary ? INSTAGRAM_LOGIN_TIMEOUT_MS : CHAT_TIMEOUT_MS,
          );
        } catch (e) {
          // The live token did answer, so this costs nothing unless Meta asks to be left alone.
          if (!comments || isMetaBackoff(e)) throw e;
          logRelayError(`instagram chat ${path}, comment token`, e);
        }
      }
      // Nothing was asked: the live token is being left alone and there is no other.
      if (!comments) return "down";
      return ingest(path, "instagram", comments.filter((comment) => comment.ts >= cutoff));
    },
  );
}

/** For platforms that push comments to us. Returns the path that took it, or null when dropped. */
export async function deliverComments(
  source: Channel,
  messages: ChatMessage[],
  paths: readonly StreamPath[],
  // Throws when the chat server cannot be reached, so null always means refused.
  mustReach = false,
): Promise<StreamPath | null> {
  if ((await getDisabledChannels()).has(source)) return null;
  let left = messages;
  let took: StreamPath | null = null;
  // A stream that is receiving first, then one whose camera is only away.
  for (const whileAway of [false, true]) {
    for (const path of paths) {
      const cutoff = await chatCutoff(path, whileAway, mustReach);
      if (cutoff === null) continue;
      const due = left.filter((message) => message.ts >= cutoff);
      if (due.length === 0) continue;
      await ingest(path, source, due);
      left = left.filter((message) => message.ts < cutoff);
      took ??= path;
    }
  }
  return took;
}

export const deliverComment = (source: Channel, message: ChatMessage, paths: readonly StreamPath[]) =>
  deliverComments(source, [message], paths);

export async function syncFacebookVideos() {
  const login = await getFacebookLogin();
  if (!login || login.expired) return;
  const { token } = login;
  const settings = await getSettings();
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .select("kind, live_video_id");
  if (error) throw error;
  await Promise.all(
    data.map(async (row) => {
      try {
        if (!(await isLiveVideoOpen(token, row.live_video_id))) return;
        await updateLiveVideo(token, row.live_video_id, {
          title: settings.title || "Live",
          description: row.kind === "public" ? settings.description : "",
        });
      } catch (e) {
        logRelayError(`update facebook ${row.kind} video`, e);
      }
    }),
  );
}

// YouTube refuses to complete a broadcast for a few seconds while it is still starting.
const END_ATTEMPTS = 3;
const END_RETRY_MS = 2000;
const END_TIMEOUT_MS = 12_000;

/** True once a read shows nothing is left open. */
async function endYouTube(path: StreamPath, retryMs: number): Promise<true | void> {
  const row = await getAccount(path === "live" ? "main" : "practice");
  if (!row?.current_broadcast_id) return true;
  const token = await accessToken(await getRefreshToken());
  for (let attempt = 1; ; attempt++) {
    const broadcast = await getBroadcast(token, row.current_broadcast_id);
    if (!isBroadcastOpen(broadcast)) return true;
    const notStarted = ["created", "ready"].includes(broadcast.status.lifeCycleStatus);
    try {
      if (!notStarted) await completeBroadcast(token, broadcast.id);
      // Never started and unbound: nothing can start it.
      else if (!isMadeOnTheSpot(broadcast) && !broadcast.contentDetails.boundStreamId) return true;
      // Ended during a slow start: nobody should be left a public broadcast that never began.
      else if (isMadeOnTheSpot(broadcast)) await deleteBroadcast(token, broadcast.id);
      else await unbindBroadcast(token, broadcast.id);
      return;
    } catch (e) {
      // Another tap or tab got there first.
      if (e instanceof Error && e.message.includes("redundantTransition")) return;
      if (attempt === END_ATTEMPTS) throw e;
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
}

/** Only ever the personal profile's video: the login holds no Page token. */
/** What the owner has to do, or true once a read shows nothing is left open. */
async function endFacebook(path: StreamPath): Promise<string | true | void> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const login = await getFacebookLogin();
  if (!login) {
    // A pasted key: there is no login to end it with.
    return (await socialLine("facebook", path)) ? "In Facebook Live Producer, press End live video." : undefined;
  }
  const row = await getFacebookVideo(kind);
  if (!row) return true;
  if (login.expired) throw new Error("Facebook login expired");
  const { token } = login;
  // A read refused for too many calls must not keep End from trying.
  const status = await getLiveVideoStatus(token, row.live_video_id).catch((e) => {
    if (!isMetaLimit(e)) throw e;
    return "LIVE";
  });
  // Never started, so deleting it loses nothing and it cannot start late.
  if (status === "UNPUBLISHED") {
    await deleteLiveVideo(token, row.live_video_id);
    // Its row goes too: Facebook cannot find it afterwards, which alone would prove nothing.
    const gone = await supabaseAdmin
      .from("facebook_live_videos")
      .delete()
      .eq("kind", kind)
      .eq("live_video_id", row.live_video_id);
    if (gone.error) logRelayError("facebook video delete", gone.error.message);
    return true;
  }
  let over: true | undefined;
  if (status === "LIVE" || status === "LIVE_STOPPED") {
    try {
      await endLiveVideo(token, row.live_video_id);
    } catch (e) {
      const now = await getLiveVideoStatus(token, row.live_video_id);
      if (now === "LIVE" || now === "LIVE_STOPPED") throw e;
    }
  } else if (status !== null && isOverStatus(status)) over = true;
  // The next stream checks at once instead of sending to the ended video.
  const { error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ updated_at: fromNow(0) })
    .eq("kind", kind);
  if (error) logRelayError("facebook video after end", error.message);
  return over;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export type EndProblem = { channel: Channel; todo: string };

/** Closes what would stay open after the video stops. Twitch needs nothing. Returns what the owner still has to do. */
export async function closePlatforms(
  path: StreamPath,
  { retryMs = END_RETRY_MS, timeoutMs = END_TIMEOUT_MS } = {},
): Promise<EndProblem[]> {
  const jobs = [
    {
      channel: "youtube" as const,
      work: endYouTube(path, retryMs),
      failed: "YouTube did not end. In YouTube Studio, open the stream and press End stream.",
    },
    {
      channel: "facebook" as const,
      work: endFacebook(path),
      failed: "Facebook did not end. Open the live video on your profile and press End live video.",
    },
    {
      channel: "instagram" as const,
      work: endInstagram(path),
      failed: "Instagram did not end. Open the live in the Instagram app and end it there.",
    },
  ];
  const results = await Promise.allSettled(jobs.map((job) => withTimeout<string | boolean | void>(job.work, timeoutMs)));
  return results.flatMap((result, i) => {
    const { channel, failed } = jobs[i];
    if (result.status === "fulfilled") return typeof result.value === "string" ? [{ channel, todo: result.value }] : [];
    logRelayError(`end ${channel} ${path}`, result.reason);
    return [{ channel, todo: failed }];
  });
}

// A slow retry. The relay polls every 15 seconds, and a little early still counts.
const RETRY_FIRST_MS = 15_000;
const RETRY_MAX_MS = 2 * 60_000;
const EARLY_MS = 5_000;
/** One poll in each long gap, for when nothing is remembered. */
const slowTurn = () => Date.now() % RETRY_MAX_MS < RETRY_FIRST_MS;

// Kept in the chat server's channel notes, which a new run clears. A video that has ended never
// opens again, so each mark names its video and one left behind cannot hide another.
const END_MARK = "end:";
const done = (id: string) => `${END_MARK}done:${id}`;
// Nothing for the site to close or to try again, and not closed either.
const byHandOnly = (id: string) => `${END_MARK}hand:${id}`;

async function openVideoIds(path: StreamPath) {
  const [account, video, instagram] = await Promise.all([
    getAccount(path === "live" ? "main" : "practice"),
    getFacebookVideo(path === "live" ? "public" : "practice"),
    // Null when it cannot be read: unlike having none.
    soon(getInstagramRow(path === "live" ? "public" : "practice"), INSTAGRAM_END_READ_MS).then(
      (row) => row?.live_id,
      () => null,
    ),
  ]);
  return { youtube: account?.current_broadcast_id, facebook: video?.live_video_id, instagram };
}

/**
 * Tries again to close what a held End left open: nothing once a channel is confirmed closed, and
 * less and less often while it fails. Returns the channels known to be closed.
 */
export async function closeLeftovers(
  path: StreamPath,
  room: Awaited<ReturnType<typeof getStreamStatus>>,
): Promise<Channel[]> {
  // With the chat server away only the saved End says there was one. Without it, or unread, a retry
  // could end a new live: the platforms are only asked.
  if (room.unreachable) {
    const ended = await endRemembered(path).catch((e) => {
      logRelayError(`end read ${path}`, e);
      return false;
    });
    if (!ended) return closedChannels(path);
  }
  const ids = room.unreachable
    ? null
    : await openVideoIds(path).catch((e) => {
        logRelayError(`end ids ${path}`, e);
        return null;
      });
  if (!ids) {
    if (slowTurn()) await closePlatforms(path);
    return [];
  }
  const marks: ChannelNotes = {};
  const closed = await Promise.all(
    (["youtube", "facebook", "instagram"] as const).map(async (channel) => {
      const id = ids[channel] ?? "none";
      const note = room.notes?.[channel] ?? "";
      // No mark speaks for a live that cannot be read.
      if (ids[channel] !== null && note === done(id)) return channel;
      if (ids[channel] !== null && note === byHandOnly(id)) return null;
      const [, kind, of, at, gap] = note.split(":");
      const same = kind === "try" && of === id;
      if (same && Date.now() < Number(at) - EARLY_MS) return null;
      let result: string | boolean | void = undefined;
      try {
        const work =
          channel === "youtube"
            ? endYouTube(path, END_RETRY_MS)
            : channel === "facebook"
              ? endFacebook(path)
              : endInstagram(path);
        result = await withTimeout<string | boolean | void>(work, END_TIMEOUT_MS);
      } catch (e) {
        logRelayError(`end ${channel} ${path}`, e);
      }
      if (result === true) {
        if (ids[channel] !== null) marks[channel] = done(id);
        return channel;
      }
      if (result === false) {
        if (ids[channel] !== null) marks[channel] = byHandOnly(id);
        return null;
      }
      const next = same ? Math.min(Number(gap) * 2, RETRY_MAX_MS) : RETRY_FIRST_MS;
      marks[channel] = `${END_MARK}try:${id}:${Date.now() + next}:${next}`;
      return null;
    }),
  );
  // Lost, it is only tried again sooner.
  if (Object.keys(marks).length) await noteChannels(path, marks).catch((e) => logRelayError(`end marks ${path}`, e));
  return closed.filter((channel) => channel !== null);
}

/**
 * Channels whose platform is never asked: all that can be said of them is that our video stopped.
 * One that cannot be read here is left out, so it stays unconfirmed.
 */
export async function sentOnlyChannels(path: StreamPath): Promise<Channel[]> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [facebook, instagram] = await Promise.all([
    getFacebookLogin().then(
      (login) => !login,
      () => false,
    ),
    Promise.all([liveLogin(), getInstagramRow(kind)]).then(
      ([account, row]) => !account || row?.state === "manual",
      () => false,
    ),
  ]);
  return ["twitch", ...(facebook ? ["facebook" as const] : []), ...(instagram ? ["instagram" as const] : [])];
}

/** The channels a failed End can ask about that are known to be closed now. */
export async function closedChannels(path: StreamPath): Promise<Channel[]> {
  const youtube = async () => {
    const row = await getAccount(path === "live" ? "main" : "practice");
    if (!row?.current_broadcast_id) return true;
    const broadcast = await getBroadcast(await accessToken(await getRefreshToken()), row.current_broadcast_id);
    if (!isBroadcastOpen(broadcast)) return true;
    // Never started and unbound: nothing can start it.
    return ["created", "ready"].includes(broadcast.status.lifeCycleStatus) && !broadcast.contentDetails.boundStreamId;
  };
  const facebook = async () => {
    const login = await getFacebookLogin();
    // A pasted key: there is no login to ask with.
    if (!login) return false;
    const row = await getFacebookVideo(path === "live" ? "public" : "practice");
    if (!row) return true;
    if (login.expired) return false;
    const status = await getLiveVideoStatus(login.token, row.live_video_id);
    return status !== null && isOverStatus(status);
  };
  const instagram = async () => {
    const account = await liveLogin();
    // A pasted key: there is no login to ask with.
    if (!account) return false;
    const row = await getInstagramRow(path === "live" ? "public" : "practice");
    // A pasted key stood in: nothing here says what Instagram did with it.
    if (row?.state === "manual" || (row && isMaking(row))) return false;
    return !row?.live_id || isInstagramClosed(account.token, row.live_id);
  };
  const asked = { youtube, facebook, instagram };
  const channels = Object.keys(asked) as (keyof typeof asked)[];
  const results = await Promise.allSettled(channels.map((c) => withTimeout(asked[c](), END_TIMEOUT_MS)));
  return channels.filter((c, i) => {
    const result = results[i];
    if (result.status === "rejected") logRelayError(`check ${c} ${path}`, result.reason);
    return result.status === "fulfilled" && result.value;
  });
}

export function logRelayError(label: string, error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  console.error(
    `[relay] ${label}:`,
    text.replace(/rtmps?:\/\/\S*/g, "[rtmp]").replace(/access_token=[^&\s]+/g, "access_token=[token]"),
  );
}

export async function getDisabledChannels(): Promise<Set<Channel>> {
  const { data, error } = await supabaseAdmin.from("live_channels").select("platform, enabled");
  // Unknown must not mean on: the relay keeps the list it has.
  if (error) throw error;
  return new Set(data.filter((row) => !row.enabled).map((row) => row.platform as Channel));
}

async function youtubeTallLine(path: StreamPath): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select("tall_ingest_url, tall_stream_name")
    .eq("account", path === "live" ? "main" : "practice")
    .maybeSingle();
  if (error) throw error;
  if (!data?.tall_ingest_url || !data.tall_stream_name) return null;
  return `${data.tall_ingest_url}/${data.tall_stream_name}`;
}

/** The result of `work`, or a failure at `until`. The work itself carries on. */
export async function within<T>(work: Promise<T>, until: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("too slow")), Math.max(0, until - Date.now()));
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

// What the last-known addresses get on top: they only read the database.
const LAST_LINE_MS = 500;
const INSTAGRAM_SPARE_MS = 1000;

/**
 * Each channel is prepared on its own. One not ready by `until` is given its last address, and the
 * work goes on: `pending` holds it, and `notes` fills as it finishes. Throws when even the last
 * address cannot be read, so the relay keeps the list it has.
 */
export async function relayOutputs(
  path: StreamPath,
  {
    tall = false,
    until = Date.now() + 6000,
    notes = {},
    pending = [],
    sending = new Set<Channel>(),
    seen = {},
  }: {
    tall?: boolean;
    until?: number;
    notes?: ChannelNotes;
    pending?: Promise<unknown>[];
    /** The channels the relay says it has a sender for. */
    sending?: Set<Channel>;
    seen?: InstagramSeen;
  } = {},
): Promise<RelayOutput[]> {
  const disabled = await within(getDisabledChannels(), until);
  // Apart from the rest: making a live can take far longer than any other channel should wait.
  const instagramNotes: ChannelNotes = {};
  type Source = {
    channel: Channel;
    shape: Shape;
    line: () => Promise<string | null>;
    last: () => Promise<string | null>;
  };
  const sources: Source[] = [
    { channel: "youtube", shape: "wide", line: () => youtubeLine(path, notes), last: () => youtubeLastLine(path) },
    ...(tall
      ? [{ channel: "youtube", shape: "tall", line: () => youtubeTallLine(path), last: () => youtubeTallLine(path) } as Source]
      : []),
    ...SOCIAL_PLATFORMS.map((platform): Source => ({
      channel: platform,
      shape: CHANNEL_SHAPES[platform][0],
      line: () =>
        platform === "facebook"
          ? facebookLine(path, notes, sending.has("facebook"))
          : platform === "instagram"
            ? instagramLine(path, instagramNotes, sending.has("instagram"), seen)
            : socialLine(platform, path),
      last: () =>
        platform === "facebook"
          ? facebookLastLine(path, sending.has("facebook"), notes)
          : platform === "instagram"
            ? instagramLastLine(path, sending.has("instagram"), seen)
            : socialLine(platform, path),
    })),
  ];
  const active = sources.filter((source) => !disabled.has(source.channel));
  // Every channel is heard out before a failure counts, so the rehearsal guard is never cut short.
  const results = await Promise.allSettled(
    active.map(async ({ channel, shape, line, last }) => {
      const work = line();
      let url: string | null;
      // Instagram has less than the others, so a slow one never costs them the reply.
      const own = channel === "instagram";
      try {
        url = await within(work, own ? until - INSTAGRAM_SPARE_MS : until);
        if (own) Object.assign(notes, instagramNotes);
      } catch (e) {
        if (own) seen.slow = work.catch(() => null).then(() => instagramNotes);
        else pending.push(work);
        logRelayError(`${channel} ${shape} ${path}`, e);
        url = await within(last(), until + LAST_LINE_MS).catch((late) => {
          if (!own) throw late;
          return unknownInstagram(path, sending.has("instagram"), seen);
        });
        // Our database failed and there is no address: never a good reply without the channel.
        if (!url && isDbError(e)) throw e;
      }
      if (own && !seen.unknown) seen.line = url ? JSON.stringify({ url, id: seen.liveId }) : "";
      return url ? [{ channel, shape, url }] : [];
    }),
  );
  return results.flatMap((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
}

// An End this recent still counts when the chat server cannot say, counted from the camera's last poll.
const END_HOLD_MS = 30 * 60_000;
const endColumn = (path: StreamPath) => (path === "live" ? "live_ended_until" : "rehearsal_ended_until");

/**
 * The End is kept in the database too, read only when the chat server does not answer.
 * Saved by End and by each poll of an ended camera; cleared by "Allow a new live".
 */
async function saveEnd(path: StreamPath, until: string | null) {
  const { error } = await supabaseAdmin.from("livestream_settings").update({ [endColumn(path)]: until }).eq("id", 1);
  if (error) throw dbError(error);
}

export const rememberEnd = (path: StreamPath) => saveEnd(path, fromNow(END_HOLD_MS));
// "Allow a new live" was pressed: when, set a hundred years back. Long past, so it holds nothing,
// and told apart from no End at all and from a plain one.
const ALLOWED_SHIFT_MS = 100 * 365 * 24 * 60 * 60_000;
export const forgetEnd = (path: StreamPath) => saveEnd(path, fromNow(-ALLOWED_SHIFT_MS));

/** A run still saying End, with the chat server away: keeps the saved End, unless Allow lifted it. */
export async function renewEnd(path: StreamPath) {
  const column = endColumn(path);
  const { error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [column]: fromNow(END_HOLD_MS) })
    .eq("id", 1)
    .or(`${column}.is.null,${column}.gte.1970-01-02`);
  if (error && error.code !== "42703") throw dbError(error);
}

/**
 * The chat server let a stream start, so an End saved before `asked` holds nothing now. It is kept as one
 * allowed then: what stopped before is still its, and no later drop is.
 */
export async function outliveEnd(path: StreamPath, asked: number) {
  const column = endColumn(path);
  const { error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [column]: new Date(asked - ALLOWED_SHIFT_MS).toISOString() })
    .eq("id", 1)
    .gte(column, "1970-01-02")
    .lt(column, new Date(asked + END_HOLD_MS).toISOString());
  if (error && error.code !== "42703") throw dbError(error);
}

/**
 * A relay that cannot reach the site renews nothing, so the open admin page brings a saved End that
 * would run out early up to the chat server's hold. Writes only when the two are a minute apart.
 */
async function keepSavedEnd(path: StreamPath, room: Awaited<ReturnType<typeof getStreamStatus>>): Promise<boolean> {
  if (!room.held) return false;
  const until = Date.now() + END_HOLD_MS - (room.source ? 0 : (room.goneMs ?? 0));
  const column = endColumn(path);
  const { data, error } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  if (error) throw dbError(error);
  const saved = Date.parse((data as unknown as Record<string, string | null>)[column] ?? "");
  if (!(saved >= until - 60_000)) await saveEnd(path, new Date(until).toISOString());
  return true;
}

async function readEnd(path: StreamPath): Promise<string | null> {
  const column = endColumn(path);
  const { data, error } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  // No such column: migration 023 has not run, so there is nothing to remember.
  if (error?.code === "42703") return null;
  if (error) throw dbError(error);
  return (data as unknown as Record<string, string | null>)[column];
}

export async function endRemembered(path: StreamPath): Promise<boolean> {
  return Date.parse((await readEnd(path)) ?? "") > Date.now();
}

// The chat server holds an End at least this long after it was last asked about.
const HOLD_CLEAR_MS = 5 * 60_000;

/**
 * When the saved End that speaks for a camera gone at `goneAt` was made, or allowed. A plain one speaks
 * for none that could only have started after its hold ran out.
 */
async function coveringEnd(path: StreamPath, goneAt: number): Promise<number | null> {
  const saved = Date.parse((await readEnd(path)) ?? "");
  const allowed = saved < Date.parse("1970-01-02");
  const made = saved + (allowed ? ALLOWED_SHIFT_MS : -END_HOLD_MS);
  return goneAt <= made + (allowed ? 0 : HOLD_CLEAR_MS) ? made : null;
}

const stoppedColumn = (path: StreamPath) => (path === "live" ? "live_sender_stopped_at" : "rehearsal_sender_stopped_at");

/** After End: the relay has said it is running no sender. `false` forgets that, for a new End. */
export async function noteSenderStopped(path: StreamPath, stopped: boolean) {
  const { error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [stoppedColumn(path)]: stopped ? new Date().toISOString() : null })
    .eq("id", 1);
  if (error && error.code !== "42703" && error.code !== "PGRST204") throw dbError(error);
}

/** When it said so, or 0. Migration 024 not run, or unreadable: nothing was said. */
async function senderStopped(path: StreamPath): Promise<number> {
  const column = stoppedColumn(path);
  const { data } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  return Date.parse((data as unknown as Record<string, string | null> | null)?.[column] ?? "") || 0;
}

export async function saveRelayStatus(path: StreamPath, csv: string) {
  const reports = parseRelayState(csv);
  if (!reports) throw new Error("Invalid relay state");
  const stamp = new Date().toISOString();
  if (reports.length) {
    const { error } = await supabaseAdmin
      .from("relay_status")
      .upsert(reports.map((report) => ({ path, ...report, updated_at: stamp })));
    if (error) throw error;
  }
  const { error } = await supabaseAdmin
    .from("relay_status")
    .delete()
    .eq("path", path)
    .lt("updated_at", stamp);
  if (error) throw error;
}

const signalColumn = (path: StreamPath) => (path === "live" ? "live_signal" : "rehearsal_signal");

/** Migration 025 not run: nothing is kept, and the page says not checked. */
export async function saveSignal(path: StreamPath, signal: Signal | null, gap: Gap | null) {
  const { error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [signalColumn(path)]: (signal || gap) && { ...signal, ...gap, at: Date.now() } })
    .eq("id", 1);
  if (error && error.code !== "42703" && error.code !== "PGRST204") throw dbError(error);
}

/** Null when unreadable, never sent, or too old to speak for now. */
async function savedSignal(path: StreamPath): Promise<{ signal: Signal | null; gap?: Gap } | null> {
  const column = signalColumn(path);
  const { data } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  const saved = (data as unknown as Record<string, (Partial<Signal & Gap> & { at: number }) | null> | null)?.[column];
  if (!saved || !(Date.now() - saved.at < STATUS_FRESH_MS)) return null;
  const { quiet, faint, one, black, still, slow, gap, ago } = saved;
  return {
    // A stop may be saved alone, which is not a reading.
    signal: quiet === undefined ? null : ({ quiet, faint, one, black, still, slow } as Signal),
    // Aged here, by one clock, from when the relay said it.
    ...(gap ? { gap: { gap, ago: (ago ?? 0) + (Date.now() - saved.at) / 1000 } } : {}),
  };
}

/** True for exactly one caller per new value. */
async function claimSetting(column: "greeted_broadcast_id" | "youtube_playlisted", value: string) {
  const { data, error } = await supabaseAdmin
    .from("livestream_settings")
    .update({ [column]: value })
    .eq("id", 1)
    .or(`${column}.is.null,${column}.neq.${value}`)
    .select("id");
  if (error) throw dbError(error);
  return data.length > 0;
}

// Claimed only once the chat can take the message, and released if posting fails,
// so a later relay poll retries. The greeting returns to site chat through the
// YouTube ingest, which never posts back, so it cannot loop.
async function greetOnce() {
  const { data, error } = await supabaseAdmin
    .from("livestream_settings")
    .select("greeting, greeted_broadcast_id")
    .eq("id", 1)
    .single();
  if (error) throw error;
  const greeting = data.greeting?.trim();
  if (!greeting) return;
  const broadcastId = (await getAccount("main"))?.current_broadcast_id;
  if (!broadcastId || broadcastId === data.greeted_broadcast_id) return;
  const token = await accessToken(await getRefreshToken());
  const broadcast = await getBroadcast(token, broadcastId);
  const liveChatId = broadcast?.snippet.liveChatId;
  if (broadcast?.status.lifeCycleStatus !== "live" || !liveChatId) return;
  if (!(await claimSetting("greeted_broadcast_id", broadcastId))) return;
  try {
    await sendChatMessage(token, liveChatId, greeting);
  } catch (e) {
    const released = await supabaseAdmin
      .from("livestream_settings")
      .update({ greeted_broadcast_id: null })
      .eq("id", 1)
      .eq("greeted_broadcast_id", broadcastId);
    if (released.error) logRelayError("release greeting", released.error.message);
    throw e;
  }
}

export async function syncTwitchDetails(extras?: TwitchExtras) {
  await updateTwitchChannel(await getSettings(), extras);
}

// Per server instance: a cold start may send the same details again, which is harmless.
let twitchStreamSynced: string | null = null;

async function syncTwitchOnAir() {
  const streamId = await getTwitchStreamId().catch(async (e) => {
    if (isCheckFailure(e)) await noteChannels("live", { twitch: cantCheck() });
    throw e;
  });
  // Not a fault, so it is never worth failing over.
  await noteChannels("live", { twitch: streamId ? onAir() : null }).catch((e) => logRelayError("twitch on air", e));
  if (!streamId || streamId === twitchStreamSynced) return;
  await syncTwitchDetails();
  twitchStreamSynced = streamId;
}

/** Asked again while late, so a sender back between relay polls is seen at the page's next read. */
export async function recheckTwitch() {
  if (await getTwitchStreamId()) await noteChannels("live", { twitch: onAir() });
}

// The email normally goes out with the YouTube broadcast. Without one, the stream itself is the trigger.
async function notifyWithoutYouTube() {
  const { live, since } = await getStreamStatus("live");
  if (live && since !== null) await notifyOnce(`since-${since}`, since);
}

const TWITCH_CHAT_CHECK_MS = 60_000;
let twitchChatCheckedAt = 0;

// Checked through the stream, not only at its start, so a revoked subscription comes back.
// What it finds is saved for the page, like a read of another platform's comments.
async function keepTwitchChat(path: StreamPath) {
  if (Date.now() - twitchChatCheckedAt < TWITCH_CHAT_CHECK_MS) return;
  twitchChatCheckedAt = Date.now();
  try {
    await ensureTwitchChat();
  } catch (e) {
    await noteReader(path, "twitch", true);
    throw e;
  }
  await noteReader(path, "twitch", false);
}

/** Twitch has one chat per channel, so a rehearsal can prove comments arrive without airing. */
export async function rehearseChat() {
  if (!(await getDisabledChannels()).has("twitch")) await keepTwitchChat("rehearsal");
}

/** Runs on every live relay poll, never for rehearsal. */
export async function goLive() {
  // Before anything that can fail: an emailed live on air must keep its window shut.
  await keepEmailWindow().catch((e) => logRelayError("email window", e));
  const disabled = await getDisabledChannels();
  const results = await Promise.allSettled([
    disabled.has("youtube") ? notifyWithoutYouTube() : greetOnce(),
    disabled.has("twitch") ? null : syncTwitchOnAir(),
    disabled.has("twitch") ? null : keepTwitchChat("live"),
  ]);
  results.forEach((result, i) => {
    if (result.status === "rejected") logRelayError(["greeting or email", "twitch details", "twitch chat"][i], result.reason);
  });
}

export async function ensureTallStreams() {
  const token = await accessToken(await getRefreshToken());
  for (const account of YOUTUBE_ACCOUNTS) {
    const stream = await ensureLiveStream(token, TALL_STREAM_TITLES[account]);
    const { error } = await supabaseAdmin
      .from("youtube_accounts")
      .update({
        tall_ingest_url: stream.ingestUrl,
        tall_stream_name: stream.streamName,
        updated_at: new Date().toISOString(),
      })
      .eq("account", account);
    if (error) throw error;
  }
}

// Longer than the 5 minutes an End holds, so it is there for any camera that may still be retrying.
const DROPPED_MS = 10 * 60_000;

export async function getAdminState() {
  // Before the chat server is read: its ages are counted back from here.
  const readAt = Date.now();
  const [settings, accounts, social, login, twitch, switches, relay, live, rehearsal, instagram, ...rest] =
    await Promise.all([
      getSettings(),
      supabaseAdmin
        .from("youtube_accounts")
        .select(
          "account, channel_title, live_stream_id, ingest_url, stream_name, tall_ingest_url, tall_stream_name",
        ),
      supabaseAdmin.from("social_destinations").select("platform, kind, stream_key, updated_at"),
      getFacebookLogin(),
      getTwitchState(),
      supabaseAdmin.from("live_channels").select("platform, enabled"),
      supabaseAdmin.from("relay_status").select("path, platform, shape, state, updated_at"),
      getStreamStatus("live"),
      getStreamStatus("rehearsal"),
      // Unreadable Instagram tables show it as hand-run, and leave the rest of the page working.
      soon(liveLogin(), INSTAGRAM_PAGE_READ_MS).catch(() => null),
      soon(getInstagramRow("public"), INSTAGRAM_PAGE_READ_MS).catch(() => null),
      soon(getInstagramRow("practice"), INSTAGRAM_PAGE_READ_MS).catch(() => null),
      // Only read: asking for the account itself may renew its token.
      soon(
        Promise.resolve(supabaseAdmin.from("instagram_account").select("expires_at").eq("id", 1).maybeSingle()),
        INSTAGRAM_PAGE_READ_MS,
      ).catch(() => ({ data: null })),
    ]);
  const instagramRows = [rest[0] as InstagramRow | null, rest[1] as InstagramRow | null];
  const commentToken = rest[2] as { data: { expires_at: string } | null };
  if (accounts.error) throw accounts.error;
  if (social.error) throw social.error;
  if (switches.error) throw switches.error;
  if (relay.error) throw relay.error;
  const [liveSaved, rehearsalSaved] = await within(
    Promise.all([keepSavedEnd("live", live), keepSavedEnd("rehearsal", rehearsal)]),
    Date.now() + 2000,
  ).catch((e) => {
    logRelayError("keep saved end", e);
    return [false, false];
  });
  // With the chat server away, the saved End is what holds, and the page can lift it.
  const holding = (path: StreamPath, room: typeof live) =>
    room.unreachable ? soon(endRemembered(path), 2000).catch(() => false) : false;
  const [liveHolding, rehearsalHolding] = await Promise.all([holding("live", live), holding("rehearsal", rehearsal)]);

  const facebook = login && {
    userName: login.userName,
    expiresAt: login.expiresAt,
    expired: login.expired,
  };

  const channels = Object.fromEntries(
    YOUTUBE_ACCOUNTS.map((a) => [
      a,
      accounts.data.find((row) => row.account === a)?.channel_title ?? null,
    ]),
  ) as Record<YouTubeAccount, string | null>;
  const destinations = Object.fromEntries(
    SOCIAL_PLATFORMS.map((platform) => [
      platform,
      Object.fromEntries(
        SOCIAL_KINDS.map((kind) => {
          const row = social.data.find((r) => r.platform === platform && r.kind === kind);
          const state: SocialDestinationState | null = row
            ? { savedAt: row.updated_at, tail: row.stream_key.slice(-4) }
            : null;
          return [kind, state];
        }),
      ),
    ]),
  ) as Record<SocialPlatform, Record<SocialKind, SocialDestinationState | null>>;

  const youtube = (account: YouTubeAccount) => accounts.data.find((row) => row.account === account);
  const youtubeTall = Object.fromEntries(
    YOUTUBE_ACCOUNTS.map((a) => [a, !!(youtube(a)?.tall_ingest_url && youtube(a)?.tall_stream_name)]),
  ) as Record<YouTubeAccount, boolean>;

  const answers = await supabaseAdmin.from("live_channel_marks").select("path, channel, on_at, off_at");
  const kept: KeptAnswer[] = answers.data ?? [];

  const channelStates = (kind: SocialKind): ChannelState[] => {
    const account: YouTubeAccount = kind === "public" ? "main" : "practice";
    const path: StreamPath = kind === "public" ? "live" : "rehearsal";
    const row = youtube(account);
    return CHANNELS.map((channel) => {
      const fresh = relay.data.filter(
        (r) =>
          r.path === path &&
          r.platform === channel &&
          Date.now() - new Date(r.updated_at).getTime() < STATUS_FRESH_MS,
      );
      const room = path === "live" ? live : rehearsal;
      const made = instagramRows[kind === "public" ? 0 : 1];
      const byHand = made?.state === "manual" && (room.live || !!room.held);
      const refused = !!made && !!refusals(made) && !isNewRun(made, room.since) && !destinations.instagram[kind];
      // This run is on the pasted key, or else the site makes the live itself.
      const auto = channel === "instagram" && !!instagram && !(byHand && !!destinations.instagram[kind]);
      // Instagram has been asked and has not answered. Not for long with no poll to follow it up.
      const making =
        auto &&
        room.live &&
        !room.held &&
        !!made &&
        (isMaking(made) || (refused && made.title.startsWith("asking"))) &&
        !isReleased(made) &&
        Date.parse(made.updated_at) > Date.now() - LOOK_AFTER_MS * 3;
      const again = room.live && markedSince(room.notes?.[channel], AGAIN_MARK, room.since);
      const unchecked =
        room.live &&
        !room.held &&
        (markedSince(room.notes?.[channel], CANT_MARK, room.since) ||
          markedSince(room.notes?.[channel], CANT_ON_MARK, room.since));
      const answer = kept.find((a) => a.path === path && a.channel === channel);
      return {
        channel,
        auto,
        started: auto && made?.state === "started",
        making,
        // Gave up with no key to fall back on: the page offers one more try.
        // Or refused, and waiting to ask again.
        retry:
          auto && room.live && !room.held && ((byHand && !isNewRun(made!, room.since)) || (refused && !making)),
        // Instagram ended it under a camera that is still sending: the page offers a new one.
        over:
          auto &&
          room.live &&
          !room.held &&
          made?.state === "over" &&
          !!made.stream_url &&
          !isNewRun(made, room.since),
        note: again
          ? ENDED_NOTES[channel]
          : room.live && !isMark(room.notes?.[channel] ?? "") && !(making && (refused || room.notes?.[channel] === INSTAGRAM_NO_ANSWER))
            ? room.notes?.[channel]
            : undefined,
        urgent: again || (room.live && URGENT_NOTES.includes(room.notes?.[channel] ?? "")),
        // A pasted key, and a rehearsal on Twitch, leave nothing to ask.
        unchecked,
        reported: fresh.length ? Math.max(...fresh.map((r) => new Date(r.updated_at).getTime())) : undefined,
        confirm: room.unreachable
          ? // Only what the channel's own answers and the relay's reports show: down, or nothing.
            fresh.length && wentDark(answer)
            ? "late"
            : undefined
          : !unchecked &&
          room.live &&
          !room.held &&
          (channel === "youtube" ||
            (channel === "facebook" && !!facebook && !facebook.expired) ||
            (channel === "twitch" && kind === "public" && !!twitch.login && !twitch.reconnect) ||
            (channel === "instagram" && auto && made?.state === "started"))
            ? confirmation(latestNote(room.notes?.[channel], answer, room.since), room.since)
            : undefined,
        enabled: switches.data.find((s) => s.platform === channel)?.enabled ?? true,
        ready:
          channel === "youtube"
            ? !!(row?.live_stream_id && row.ingest_url && row.stream_name)
            : channel === "instagram" && instagram
              ? true
              : channel === "facebook" && facebook
                ? !facebook.expired
              : !!destinations[channel][kind],
        shapes: CHANNEL_SHAPES[channel].filter(
          (shape) => channel !== "youtube" || shape === "wide" || youtubeTall[account],
        ),
        relay: fresh.length
          ? (Object.fromEntries(fresh.map((r) => [r.shape, r.state])) as ChannelState["relay"])
          : null,
      };
    });
  };
  const network: ChannelStates = {
    public: channelStates("public"),
    practice: channelStates("practice"),
  };

  // Whose comments can arrive: silence from one that cannot is not a quiet audience.
  // Unreadable counts as not read, so nothing is taken for listening.
  const reads = await supabaseAdmin.from("live_comment_reads").select("path, channel, failing, read_at");
  const commentReads: { path: string; channel: string; failing: boolean; read_at: string }[] = reads.data ?? [];
  const comments = (room: typeof live, kind: SocialKind) => {
    const can: Record<Channel, boolean> = {
      youtube: !!youtube(kind === "public" ? "main" : "practice"),
      facebook: !!facebook && !facebook.expired,
      twitch: !!twitch.login && !twitch.reconnect,
      instagram: !!instagram || Date.parse(commentToken.data?.expires_at ?? "") > Date.now(),
    };
    return Object.fromEntries(
      CHANNELS.map((c) => {
        const saved = commentReads.find((r) => r.channel === c && r.path === (kind === "public" ? "live" : "rehearsal") &&
          Date.now() - Date.parse(r.read_at) < COMMENT_READ_FRESH_MS);
        // Twitch sends its comments to us: only a chat connection found broken stops them.
        const read = c === "twitch" ? !saved?.failing : !!saved && !saved.failing;
        return [c, !can[c] ? "none" : read ? "ok" : "down"];
      }),
    ) as Record<Channel, "ok" | "down" | "none">;
  };
  const lately = (room: typeof live) => !room.live && !room.held && room.goneMs != null && room.goneMs < DROPPED_MS;
  // An End's hold run out or lifted: the page is told when it was made.
  const ends = new Map<typeof live, number | null>();
  await Promise.all(
    ([["live", live], ["rehearsal", rehearsal]] as const).map(async ([path, room]) => {
      if (!lately(room)) return;
      const end = soon(coveringEnd(path, readAt - room.goneMs!), INSTAGRAM_PAGE_READ_MS);
      ends.set(room, await end.catch(() => null));
    }),
  );
  const [liveStopped, rehearsalStopped] = await Promise.all(
    (["live", "rehearsal"] as const).map((path) => soon(senderStopped(path), INSTAGRAM_PAGE_READ_MS).catch(() => 0)),
  );
  const [liveSignal, rehearsalSignal] = await Promise.all(
    (["live", "rehearsal"] as const).map((path) => soon(savedSignal(path), INSTAGRAM_PAGE_READ_MS).catch(() => null)),
  );
  const roomState = (
    room: typeof live,
    endSaved: boolean,
    savedEnd: boolean,
    kind: SocialKind,
    stopped: number,
    seen: Awaited<ReturnType<typeof savedSignal>>,
  ) => ({
    signal: room.live ? (seen?.signal ?? null) : null,
    gap: room.live ? seen?.gap : undefined,
    comments: comments(room, kind),
    // True only once the End that the chat server holds is known to be in the database.
    endSaved,
    savedEnd,
    unreachable: !!room.unreachable,
    receiving: room.live,
    since: room.live ? room.since : null,
    // When the last live stopped: what End's answers are tied to.
    endedAt: room.endedAt,
    held: !!room.held,
    source: !!room.source,
    returned: !!room.returned,
    // The camera left lately and may come back: End is still offered. Not one an End covers: had it come
    // back after the hold, it would have gone again too late for that End to cover.
    dropped: lately(room) && ends.get(room) == null,
    ended: ends.get(room) ?? null,
    // Live for a while and the streaming server has not asked what to send.
    // The chat server's count is old just after it was away: a report saved since then shows the relay asking.
    silent:
      room.live &&
      !relay.data.some(
        (r) => r.path === (kind === "public" ? "live" : "rehearsal") && readAt - Date.parse(r.updated_at) <= SILENT_MS,
      ) &&
      Date.now() - (room.since ?? Date.now()) > SILENT_MS &&
      room.polledMs !== undefined &&
      (room.polledMs === null || room.polledMs > SILENT_MS),
    // Ended with the camera still there, but the relay has stopped asking, so it may not have heard.
    unheard: !!room.held && !!room.source && (room.polledMs ?? 0) > STATUS_FRESH_MS,
    // Ended, and the relay has since said it is running nothing.
    stopped: !!room.held && !!stopped,
  });

  let thumbnailUrl: string | null = null;
  if (settings.thumbnail_path) {
    const signed = await supabaseAdmin.storage
      .from(THUMBNAIL_BUCKET)
      .createSignedUrl(settings.thumbnail_path, 3600);
    if (signed.error) throw signed.error;
    thumbnailUrl = signed.data.signedUrl;
  }

  return {
    settings: {
      title: settings.title,
      description: settings.description,
      privacy: settings.privacy,
      notify: settings.notify_subscribers,
      embeddable: settings.embeddable,
      dvr: settings.dvr,
      madeForKids: settings.made_for_kids,
      thumbnailUrl,
      tags: settings.tags,
      greeting: settings.greeting,
      playlist: settings.youtube_playlist_id,
      paidPromotion: settings.paid_promotion,
      twitchLabels: settings.twitch_labels,
    },
    channels,
    destinations,
    facebook,
    instagramAuto: !!instagram,
    // Changes when either Instagram token does, so an old check of it is dropped.
    instagramTokens: `${instagram?.savedAt ?? ""} ${commentToken.data?.expires_at ?? ""}`,
    twitch,
    youtubeTall,
    network,
    status: {
      live: roomState(live, liveSaved, liveHolding, "public", liveStopped, liveSignal),
      rehearsal: roomState(rehearsal, rehearsalSaved, rehearsalHolding, "practice", rehearsalStopped, rehearsalSignal),
    },
  };
}

export type AdminState = Awaited<ReturnType<typeof getAdminState>>;
