import { supabaseAdmin } from "../../lib/supabase-admin";
import { getStreamStatus, type StreamPath } from "./live";
import { CHAT_TIMEOUT_MS, ingest, noteChannels, type ChannelNotes, type ChatMessage } from "./live-chat";
import { instagramAccount, listLiveMediaComments, listLiveSetups } from "./instagram";
import {
  assertUserToken,
  createLiveVideo,
  deleteLiveVideo,
  endLiveVideo,
  getLiveVideoStatus,
  isLiveVideoOpen,
  isOpenStatus,
  PageLoginError,
  listLiveComments,
  openLiveComments,
  updateLiveVideo,
  type FacebookPrivacy,
} from "./facebook";
import {
  CHANNELS,
  CHANNEL_SHAPES,
  STATUS_FRESH_MS,
  emailCutoff,
  parseRelayState,
  type Channel,
  type ChannelState,
  type ChannelStates,
  type RelayOutput,
  type Shape,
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
  } = {},
): Promise<string | null> {
  const row = await getAccount(account);
  if (!row?.live_stream_id) throw new Error(`YouTube ${account} is not connected`);
  const settings = await getSettings();
  const token = await accessToken(await getRefreshToken());
  const existing = row.current_broadcast_id
    ? await getBroadcast(token, row.current_broadcast_id)
    : undefined;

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
    const probe = await supabaseAdmin.from("youtube_accounts").update({ account }).eq("account", account);
    if (probe.error) throw dbError(probe.error);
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
};

const DB_NOTE = "The site could not reach its saved settings. Trying again.";

function channelNote(channel: keyof typeof NOTES, error: unknown): string {
  if (isDbError(error)) return DB_NOTE;
  if (error instanceof PageLoginError) return error.message;
  const { auth, code } = error as { auth?: boolean; code?: number };
  return NOTES[channel][auth || code === 190 ? "auth" : "other"];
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
  try {
    const broadcastId = await syncBroadcast(account);
    notes.youtube = null;
    // Ended or dropped while this was being made: nobody gets an email about it.
    if (path === "live" && broadcastId) {
      const room = await getStreamStatus(path);
      if (room.live && room.since !== null && !room.held && !room.unreachable) {
        await notifyOnce(broadcastId, room.since).catch((e) => logRelayError("notify", e));
      }
    }
  } catch (e) {
    notes.youtube = channelNote("youtube", e);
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
const YOUTUBE_RATE_WAIT_MS = 60_000;

// For this table `updated_at` is when comments are next due: nothing else reads it.
async function delayYouTubeChat(account: YouTubeAccount, ms: number) {
  const { error } = await supabaseAdmin
    .from("youtube_accounts")
    .update({ updated_at: fromNow(ms) })
    .eq("account", account);
  if (error) throw error;
}

export async function syncYouTubeChat(path: StreamPath): Promise<number> {
  const account = path === "live" ? "main" : "practice";
  const { data, error } = await supabaseAdmin
    .from("youtube_accounts")
    .select("current_broadcast_id, live_chat_id, chat_broadcast_id")
    .eq("account", account)
    .maybeSingle();
  if (error) throw error;
  if (!data?.current_broadcast_id) return 0;
  const { held, since } = await getStreamStatus(path);
  // An ended live has no comments left to read.
  if (held) return 0;
  const long = since !== null && Date.now() - since > YOUTUBE_LONG_LIVE_MS;
  const every = long ? YOUTUBE_LONG_LIVE_EVERY_MS : YOUTUBE_COMMENTS_EVERY_MS;
  const claim = await supabaseAdmin
    .from("youtube_accounts")
    .update({ updated_at: fromNow(every) })
    .eq("account", account)
    .lte("updated_at", fromNow(0))
    .select("account");
  if (claim.error) throw claim.error;
  if (claim.data.length === 0) return 0;
  try {
    const token = await accessToken(await getRefreshToken());
    let liveChatId = data.chat_broadcast_id === data.current_broadcast_id ? data.live_chat_id : null;
    if (!liveChatId) {
      const broadcast = await getBroadcast(token, data.current_broadcast_id);
      liveChatId = broadcast?.snippet.liveChatId ?? null;
      if (!isBroadcastOpen(broadcast) || !liveChatId) return 0;
      await saveChatId(account, liveChatId, data.current_broadcast_id);
    }
    const { messages, waitMs } = await listChatMessages(token, liveChatId);
    if (waitMs > every) await delayYouTubeChat(account, waitMs);
    return await ingest(path, "youtube", messages);
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    if (CHAT_GONE.test(why)) {
      await saveChatId(account, null, null);
      return 0;
    }
    // Only comments wait: video, End live and the next broadcast never look at this.
    if (/quotaExceeded|dailyLimitExceeded/.test(why)) await delayYouTubeChat(account, YOUTUBE_QUOTA_WAIT_MS);
    else if (/rateLimitExceeded/i.test(why)) await delayYouTubeChat(account, YOUTUBE_RATE_WAIT_MS);
    else throw e;
    logRelayError(`youtube comments paused ${path}`, e);
    return 0;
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

async function getFacebookLogin() {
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
    .select("live_video_id, stream_url, updated_at")
    .eq("kind", kind)
    .maybeSingle();
  if (error) throw dbError(error);
  return data;
}

async function claimFacebookVideo(
  kind: SocialKind,
  previous: string | null,
  next: { id: string; streamUrl: string },
): Promise<boolean> {
  const values = {
    live_video_id: next.id,
    stream_url: next.streamUrl,
    // Just made, so no status read is due yet.
    updated_at: fromNow(FACEBOOK_STATUS_EVERY_MS),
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

// The relay asks every 15 seconds, and each status read counts against Meta's limit.
const FACEBOOK_STATUS_EVERY_MS = 120_000;

/**
 * True when the video's status should be read: every 2 minutes, and at once when the stream
 * started after the last read, as the video may have ended in between. `updated_at` is when
 * the next one is due. Each read pushes it a further 2 minutes, so a connection that keeps
 * dropping still averages one read per 2 minutes.
 */
async function claimStatusCheck(path: StreamPath, kind: SocialKind, due: string): Promise<boolean> {
  const dueAt = Date.parse(due);
  if (dueAt > Date.now()) {
    const { since } = await getStreamStatus(path);
    if (!since || since <= dueAt - FACEBOOK_STATUS_EVERY_MS) return false;
  }
  const { data, error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ updated_at: new Date(Math.max(dueAt, Date.now()) + FACEBOOK_STATUS_EVERY_MS).toISOString() })
    .eq("kind", kind)
    .eq("updated_at", due)
    .select("kind");
  if (error) throw dbError(error);
  return data.length > 0;
}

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
  if (row) {
    if (!(await claimStatusCheck(path, kind, row.updated_at))) return row.stream_url;
    try {
      const status = await getLiveVideoStatus(token, row.live_video_id);
      notes.facebook = null;
      stopped = status === "LIVE_STOPPED";
      if (stopped && Date.now() - Date.parse(row.updated_at) < FACEBOOK_RESUME_MS) {
        // Put back, so the time it stopped is still counted from the last read that found it live.
        const { error } = await supabaseAdmin
          .from("facebook_live_videos")
          .update({ updated_at: row.updated_at })
          .eq("kind", kind)
          .eq("live_video_id", row.live_video_id);
        if (error) throw dbError(error);
        return row.stream_url;
      }
      if (!stopped && isOpenStatus(status)) return row.stream_url;
    } catch (e) {
      notes.facebook = channelNote("facebook", e);
      logRelayError("facebook video status", e);
      return row.stream_url;
    }
  }

  await assertUserToken(token);

  const settings = await getSettings();
  const privacy: FacebookPrivacy = kind === "public" ? "EVERYONE" : "SELF";
  // Nothing is made while it could not be saved: a write that changes nothing goes first.
  const probe = await supabaseAdmin.from("facebook_live_videos").update({ kind }).eq("kind", kind);
  if (probe.error) throw dbError(probe.error);
  const spare = unsavedVideos.get(kind);
  const video =
    spare && (await getLiveVideoStatus(token, spare.id)) === "UNPUBLISHED"
      ? spare
      : await createLiveVideo(token, {
          title: settings.title || "Live",
          description: kind === "public" ? settings.description : "",
          privacy,
        });
  unsavedVideos.set(kind, video);
  notes.facebook = null;
  // A write that failed deletes nothing: another poll may be saving this same video, and one that
  // is never sent to never shows. It is used by the next poll that needs a video.
  const claimed = await claimFacebookVideo(kind, row?.live_video_id ?? null, video);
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
  return video.streamUrl;
}

async function facebookLine(path: StreamPath, notes: ChannelNotes = {}): Promise<string | null> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const login = await getFacebookLogin();
  if (!login) return socialLine("facebook", path);
  if (login.expired) return null;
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
async function facebookLastLine(path: StreamPath): Promise<string | null> {
  const login = await getFacebookLogin();
  if (!login) return socialLine("facebook", path);
  if (login.expired) return null;
  return (await getFacebookVideo(path === "live" ? "public" : "practice"))?.stream_url ?? null;
}

// Clocks differ a little between each platform and the chat server.
const CHAT_CLOCK_SLACK_MS = 30_000;

/** Oldest comment time that belongs to the stream on this path, or null when it is off air. */
async function chatCutoff(path: StreamPath): Promise<number | null> {
  const { live, since } = await getStreamStatus(path);
  return live ? (since ?? 0) - CHAT_CLOCK_SLACK_MS : null;
}

// Meta allows an app 200 calls an hour per daily user, and this app has about one. An hour
// of live makes at most about 32 status checks, then 80 streams with 80 reads beside them,
// however often the connection drops. Without the stream it is 90 reads.
const FACEBOOK_COMMENTS_EVERY_MS = 40_000;
// A stream attempt keeps the polled read away this long: longer than one stream and its reconnect.
const FACEBOOK_STREAM_HOLD_MS = 65_000;
// The next attempt may start once this much of the hold is left, so they are 45 seconds apart.
const FACEBOOK_STREAM_EARLY_MS = 20_000;
const FACEBOOK_STREAM_MS = 50_000;
// The relay asks every 5 seconds; Instagram is read every third time.
const INSTAGRAM_COMMENTS_EVERY_MS = 14_000;
const META_BACKOFF_MS = 5 * 60_000;
// Rate limits, then a token Meta no longer accepts.
const META_BACKOFF_CODES = new Set([4, 17, 32, 613, 80001, 80002, 190]);

const fromNow = (delay: number) => new Date(Date.now() + delay).toISOString();

function isMetaBackoff(error: unknown) {
  const { code, status } = error as { code?: number; status?: number };
  return status === 429 || META_BACKOFF_CODES.has(code ?? 0);
}

type CommentTable = "facebook_live_videos" | "instagram_account";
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
  read: (row: Row) => Promise<number>,
): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from(table)
    .update({ comments_next_at: fromNow(every) })
    .eq(key.column, key.value)
    .or(`comments_next_at.is.null,comments_next_at.lte.${fromNow(0)}`)
    .select(columns);
  if (error) throw error;
  if (data.length === 0) return 0;
  try {
    return await read(data[0] as Row);
  } catch (e) {
    if (isMetaBackoff(e)) await backOffComments(table, key);
    throw e;
  }
}

async function readFacebookComments(path: StreamPath, token: string, videoId: string, cutoff: number) {
  const comments = await listLiveComments(token, videoId);
  // A video left over from an earlier stream must not replay its comments.
  return ingest(path, "facebook", comments.filter((comment) => comment.ts >= cutoff));
}

export async function syncFacebookChat(path: StreamPath): Promise<number> {
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const [login, cutoff] = await Promise.all([getFacebookLogin(), chatCutoff(path)]);
  if (!login || login.expired || cutoff === null) return 0;
  return onCommentSchedule<{ live_video_id: string }>(
    "facebook_live_videos",
    { column: "kind", value: kind },
    FACEBOOK_COMMENTS_EVERY_MS,
    "live_video_id",
    (row) => readFacebookComments(path, login.token, row.live_video_id, cutoff),
  );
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
 * Returns the seconds to wait before calling again.
 */
export async function streamFacebookChat(
  path: StreamPath,
  caller: AbortSignal,
  limitMs = FACEBOOK_STREAM_MS,
): Promise<number> {
  const deadline = AbortSignal.timeout(limitMs);
  const kind: SocialKind = path === "live" ? "public" : "practice";
  const key = { column: "kind", value: kind };
  const target = await facebookChatTarget(path);
  if (!target) return STREAM_IDLE;
  // Claimed before calling Meta: a relay that restarts over and over cannot open streams faster.
  const claim = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ comments_next_at: fromNow(FACEBOOK_STREAM_HOLD_MS) })
    .eq("kind", kind)
    .or(`comments_next_at.is.null,comments_next_at.lte.${fromNow(FACEBOOK_STREAM_EARLY_MS)}`)
    .select("live_video_id");
  if (claim.error) throw claim.error;
  const row = claim.data[0];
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

  const stop = new AbortController();
  const fail = async (e: unknown) => {
    logRelayError(`facebook comment stream ${path}`, e);
    if (!isMetaBackoff(e)) return STREAM_FAILED;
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
  let gap: Promise<unknown> | undefined;
  try {
    const signal = AbortSignal.any([caller, deadline, stop.signal]);
    // Meta does not replay, so a read goes with every attempt: it fills what was said between two
    // streams, and keeps comments coming when streams are refused to a relay that keeps restarting.
    gap = readFacebookComments(path, target.token, row.live_video_id, target.cutoff).catch(async (e) => {
      logRelayError(`facebook chat ${path}`, e);
      if (isMetaBackoff(e)) await backOffComments("facebook_live_videos", key);
    });
    const events = await openLiveComments(target.token, row.live_video_id, signal);
    for await (const messages of events) {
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
    return await fail(deadline.aborted ? new Error("comment stream sent nothing") : e);
  } finally {
    await sending;
    await gap;
  }
}

// How long before the stream an Instagram live may have been set up and still be this one.
const INSTAGRAM_SETUP_LEAD_MS = 30 * 60_000;

// Beside the webhook, which Meta may not send without Advanced Access. The chat server drops the double.
export async function syncInstagramChat(path: StreamPath): Promise<number> {
  const account = await instagramAccount();
  if (!account || Date.parse(account.expires_at) <= Date.now()) return 0;
  const cutoff = await chatCutoff(path);
  if (cutoff === null) return 0;
  return onCommentSchedule<{ comments_media: string | null }>(
    "instagram_account",
    { column: "id", value: 1 },
    INSTAGRAM_COMMENTS_EVERY_MS,
    "comments_media",
    async (row) => {
      const signal = AbortSignal.timeout(CHAT_TIMEOUT_MS);
      const setups = await listLiveSetups(account.access_token, signal);
      // Only the newest setup counts: anything older is an earlier or abandoned one.
      const newest = setups.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
      if (!newest) return 0;
      const pick = `${path}:${newest.id}`;
      // A reconnect restarts the stream's clock, so a setup already followed stays good.
      if (row.comments_media !== pick) {
        const earliest = cutoff + CHAT_CLOCK_SLACK_MS - INSTAGRAM_SETUP_LEAD_MS;
        if (!(Date.parse(newest.timestamp) >= earliest)) return 0;
        const saved = await supabaseAdmin.from("instagram_account").update({ comments_media: pick }).eq("id", 1);
        if (saved.error) throw saved.error;
      }
      const comments = await listLiveMediaComments(account.access_token, newest.id, signal);
      return ingest(path, "instagram", comments.filter((comment) => comment.ts >= cutoff));
    },
  );
}

/** For platforms that push comments to us. Returns the path that took it, or null when dropped. */
export async function deliverComment(
  source: Channel,
  message: ChatMessage,
  paths: readonly StreamPath[],
): Promise<StreamPath | null> {
  if ((await getDisabledChannels()).has(source)) return null;
  for (const path of paths) {
    const cutoff = await chatCutoff(path);
    if (cutoff === null || message.ts < cutoff) continue;
    await ingest(path, source, [message]);
    return path;
  }
  return null;
}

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
  const status = await getLiveVideoStatus(token, row.live_video_id);
  // Never started, so deleting it loses nothing and it cannot start late.
  let gone: true | undefined;
  if (status === "UNPUBLISHED") {
    await deleteLiveVideo(token, row.live_video_id);
    gone = true;
  } else if (status === "LIVE" || status === "LIVE_STOPPED") {
    try {
      await endLiveVideo(token, row.live_video_id);
    } catch (e) {
      const now = await getLiveVideoStatus(token, row.live_video_id);
      if (now === "LIVE" || now === "LIVE_STOPPED") throw e;
    }
  } else gone = true;
  // The next stream checks at once instead of sending to the ended video.
  const { error } = await supabaseAdmin
    .from("facebook_live_videos")
    .update({ updated_at: fromNow(0) })
    .eq("kind", kind);
  if (error) logRelayError("facebook video after end", error.message);
  return gone;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export type EndProblem = { channel: Channel; todo: string };

/**
 * Closes what would stay open after the video stops. Twitch needs nothing, and Instagram has
 * no way to be ended from here. Returns what the owner still has to do.
 */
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
  ];
  const results = await Promise.allSettled(jobs.map((job) => withTimeout<string | true | void>(job.work, timeoutMs)));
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

async function openVideoIds(path: StreamPath) {
  const [account, video] = await Promise.all([
    getAccount(path === "live" ? "main" : "practice"),
    getFacebookVideo(path === "live" ? "public" : "practice"),
  ]);
  return { youtube: account?.current_broadcast_id, facebook: video?.live_video_id };
}

/**
 * Tries again to close what a held End left open: nothing once a channel is confirmed closed, and
 * less and less often while it fails. Returns the channels known to be closed.
 */
export async function closeLeftovers(
  path: StreamPath,
  room: Awaited<ReturnType<typeof getStreamStatus>>,
): Promise<Channel[]> {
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
    (["youtube", "facebook"] as const).map(async (channel) => {
      const id = ids[channel] ?? "none";
      const note = room.notes?.[channel] ?? "";
      if (note === done(id)) return channel;
      const [, kind, of, at, gap] = note.split(":");
      const same = kind === "try" && of === id;
      if (same && Date.now() < Number(at) - EARLY_MS) return null;
      let result: string | true | void = undefined;
      try {
        const work = channel === "youtube" ? endYouTube(path, END_RETRY_MS) : endFacebook(path);
        result = await withTimeout<string | true | void>(work, END_TIMEOUT_MS);
      } catch (e) {
        logRelayError(`end ${channel} ${path}`, e);
      }
      if (result === true) {
        marks[channel] = done(id);
        return channel;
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
    return !["UNPUBLISHED", "LIVE", "LIVE_STOPPED"].includes(status ?? "");
  };
  const asked = { youtube, facebook };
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
  }: { tall?: boolean; until?: number; notes?: ChannelNotes; pending?: Promise<unknown>[] } = {},
): Promise<RelayOutput[]> {
  const disabled = await within(getDisabledChannels(), until);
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
      line: () => (platform === "facebook" ? facebookLine(path, notes) : socialLine(platform, path)),
      last: () => (platform === "facebook" ? facebookLastLine(path) : socialLine(platform, path)),
    })),
  ];
  const active = sources.filter((source) => !disabled.has(source.channel));
  return (
    await Promise.all(
      active.map(async ({ channel, shape, line, last }) => {
        const work = line();
        let url: string | null;
        try {
          url = await within(work, until);
        } catch (e) {
          pending.push(work);
          logRelayError(`${channel} ${shape} ${path}`, e);
          url = await within(last(), until + LAST_LINE_MS);
          // Our database failed and there is no address: never a good reply without the channel.
          if (!url && isDbError(e)) throw e;
        }
        return url ? [{ channel, shape, url }] : [];
      }),
    )
  ).flat();
}

// As long as the chat server holds an ended live, counted from the camera's last poll.
const END_HOLD_MS = 5 * 60_000;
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
export const forgetEnd = (path: StreamPath) => saveEnd(path, null);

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

export async function endRemembered(path: StreamPath): Promise<boolean> {
  const column = endColumn(path);
  const { data, error } = await supabaseAdmin.from("livestream_settings").select(column).eq("id", 1).single();
  // No such column: migration 023 has not run, so there is nothing to remember.
  if (error?.code === "42703") return false;
  if (error) throw dbError(error);
  return Date.parse((data as unknown as Record<string, string | null>)[column] ?? "") > Date.now();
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
  const streamId = await getTwitchStreamId();
  if (!streamId || streamId === twitchStreamSynced) return;
  await syncTwitchDetails();
  twitchStreamSynced = streamId;
}

// The email normally goes out with the YouTube broadcast. Without one, the stream itself is the trigger.
async function notifyWithoutYouTube() {
  const { live, since } = await getStreamStatus("live");
  if (live && since !== null) await notifyOnce(`since-${since}`, since);
}

const TWITCH_CHAT_CHECK_MS = 60_000;
let twitchChatCheckedAt = 0;

// Checked through the stream, not only at its start, so a revoked subscription comes back.
async function keepTwitchChat() {
  if (Date.now() - twitchChatCheckedAt < TWITCH_CHAT_CHECK_MS) return;
  twitchChatCheckedAt = Date.now();
  await ensureTwitchChat();
}

/** Twitch has one chat per channel, so a rehearsal can prove comments arrive without airing. */
export async function rehearseChat() {
  if (!(await getDisabledChannels()).has("twitch")) await keepTwitchChat();
}

/** Runs on every live relay poll, never for rehearsal. */
export async function goLive() {
  // Before anything that can fail: an emailed live on air must keep its window shut.
  await keepEmailWindow().catch((e) => logRelayError("email window", e));
  const disabled = await getDisabledChannels();
  const results = await Promise.allSettled([
    disabled.has("youtube") ? notifyWithoutYouTube() : greetOnce(),
    disabled.has("twitch") ? null : syncTwitchOnAir(),
    disabled.has("twitch") ? null : keepTwitchChat(),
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
  const [settings, accounts, social, login, twitch, switches, relay, live, rehearsal] =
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
    ]);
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
      return {
        channel,
        note: room.live && !room.notes?.[channel]?.startsWith(END_MARK) ? room.notes?.[channel] : undefined,
        enabled: switches.data.find((s) => s.platform === channel)?.enabled ?? true,
        ready:
          channel === "youtube"
            ? !!(row?.live_stream_id && row.ingest_url && row.stream_name)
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

  const roomState = (room: typeof live, endSaved: boolean) => ({
    // True only once the End that the chat server holds is known to be in the database.
    endSaved,
    unreachable: !!room.unreachable,
    receiving: room.live,
    held: !!room.held,
    source: !!room.source,
    returned: !!room.returned,
    // The camera left lately and may come back: End is still offered.
    dropped: !room.live && !room.held && room.goneMs != null && room.goneMs < DROPPED_MS,
    // Live for a while and the streaming server has not asked what to send.
    silent:
      room.live &&
      Date.now() - (room.since ?? Date.now()) > STATUS_FRESH_MS &&
      room.polledMs !== undefined &&
      (room.polledMs === null || room.polledMs > STATUS_FRESH_MS),
    // Ended with the camera still there, but the relay has stopped asking, so it may not have heard.
    unheard: !!room.held && !!room.source && (room.polledMs ?? 0) > STATUS_FRESH_MS,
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
    twitch,
    youtubeTall,
    network,
    status: {
      live: roomState(live, liveSaved),
      rehearsal: roomState(rehearsal, rehearsalSaved),
    },
  };
}

export type AdminState = Awaited<ReturnType<typeof getAdminState>>;
