import { CHAT_TIMEOUT_MS, PLATFORM_TIMEOUT_MS, type ChatMessage } from "./live-chat";

export const YOUTUBE_ACCOUNTS = ["main", "practice"] as const;
export type YouTubeAccount = (typeof YOUTUBE_ACCOUNTS)[number];
export type Privacy = "public" | "unlisted" | "private";

export const OAUTH_COOKIE = "yt-oauth";
const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/youtube";
export const STREAM_TITLES: Record<YouTubeAccount, string> = {
  main: "Portfolio relay",
  practice: "Portfolio rehearsal",
};
export const TALL_STREAM_TITLES: Record<YouTubeAccount, string> = {
  main: "Portfolio relay tall",
  practice: "Portfolio rehearsal tall",
};

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function youtubeRedirectUri(request: Request): string {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  return `${proto}://${host}/api/admin/youtube/callback`;
}

export function youtubeAuthUrl(state: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: env("GOOGLE_OAUTH_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent select_account",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Record<string, string>> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: env("GOOGLE_OAUTH_CLIENT_SECRET"),
      ...body,
    }),
    signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS),
  });
  const data = await res.json();
  if (!res.ok) {
    const message = `Google token ${res.status}: ${data.error_description || data.error}`;
    throw Object.assign(new Error(message), { auth: data.error === "invalid_grant", status: res.status });
  }
  return data;
}

export async function exchangeCode(code: string, redirectUri: string) {
  const data = await tokenRequest({
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  if (!data.refresh_token) throw new Error("Google returned no refresh token");
  return { refreshToken: data.refresh_token, accessToken: data.access_token };
}

const accessTokens = new Map<string, { token: string; expires: number }>();

export function forgetAccessToken(refreshToken: string) {
  accessTokens.delete(refreshToken);
}

export async function accessToken(refreshToken: string): Promise<string> {
  const cached = accessTokens.get(refreshToken);
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const data = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
  accessTokens.set(refreshToken, {
    token: data.access_token,
    expires: Date.now() + Number(data.expires_in) * 1000,
  });
  return data.access_token;
}

async function yt(token: string, path: string, init: RequestInit = {}) {
  const hasJson = typeof init.body === "string";
  const res = await fetch(`${API}${path}`, {
    signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS),
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(hasJson ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) {
    const message = `YouTube ${init.method || "GET"} ${path.split("?")[0]} ${res.status}: ${await res.text()}`;
    throw Object.assign(new Error(message), { auth: res.status === 401, status: res.status });
  }
  return res.status === 204 ? null : res.json();
}

export async function fetchChannelTitle(token: string): Promise<string> {
  const data = await yt(token, "/channels?part=snippet&mine=true");
  const title = data.items?.[0]?.snippet?.title;
  if (!title) throw new Error("That Google account has no YouTube channel");
  return title;
}

export type LiveStream = { id: string; ingestUrl: string; streamName: string };

function toLiveStream(item: {
  id: string;
  cdn: { ingestionInfo: { rtmpsIngestionAddress: string; streamName: string } };
}): LiveStream {
  return {
    id: item.id,
    ingestUrl: item.cdn.ingestionInfo.rtmpsIngestionAddress,
    streamName: item.cdn.ingestionInfo.streamName,
  };
}

/**
 * False when the saved streams are gone from the channel. A longer list than one page proves nothing,
 * and neither does an empty one: null.
 */
export async function streamsExist(token: string, id: string, tallName: string | null): Promise<boolean | null> {
  const list = await yt(token, "/liveStreams?part=id,cdn&mine=true&maxResults=50");
  const items: { id: string; cdn?: { ingestionInfo?: { streamName?: string } } }[] = list.items ?? [];
  if (list.nextPageToken) return true;
  if (!items.length) return null;
  return (
    items.some((s) => s.id === id) &&
    (!tallName || items.some((s) => s.cdn?.ingestionInfo?.streamName === tallName))
  );
}

export async function ensureLiveStream(token: string, title: string): Promise<LiveStream> {
  const list = await yt(token, "/liveStreams?part=id,snippet,cdn&mine=true&maxResults=50");
  const existing = list.items?.find(
    (s: { snippet: { title: string }; cdn: { ingestionType: string } }) =>
      s.snippet.title === title && s.cdn.ingestionType === "rtmp",
  );
  if (existing) return toLiveStream(existing);
  const created = await yt(token, "/liveStreams?part=snippet,cdn,contentDetails", {
    method: "POST",
    body: JSON.stringify({
      snippet: { title },
      cdn: { ingestionType: "rtmp", resolution: "variable", frameRate: "variable" },
      contentDetails: { isReusable: true },
    }),
  });
  return toLiveStream(created);
}

export type BroadcastSpec = {
  title: string;
  description: string;
  privacy: Privacy;
  scheduledStart: string;
  embeddable: boolean;
  dvr: boolean;
  madeForKids: boolean;
};

export type Broadcast = {
  id: string;
  snippet: { title?: string; publishedAt?: string; scheduledStartTime: string; liveChatId?: string };
  status: { lifeCycleStatus: string; privacyStatus?: string };
  contentDetails: { boundStreamId?: string } & Record<string, unknown>;
};

export async function getBroadcast(token: string, id: string): Promise<Broadcast | undefined> {
  const data = await yt(token, `/liveBroadcasts?part=id,snippet,status,contentDetails&id=${id}`);
  // An answer without the list says nothing: it must not read as a broadcast that is gone.
  if (!data.items) throw Object.assign(new Error("YouTube did not say whether the broadcast exists"), { status: 502 });
  return data.items[0];
}

type ChatSnippet = {
  type: string;
  publishedAt: string;
  displayMessage: string;
  superChatDetails?: { userComment?: string; amountDisplayString: string };
  memberMilestoneChatDetails?: { userComment?: string };
};

/** What the viewer typed. Notices YouTube writes itself (stickers, joins, gifts) carry none. */
function viewerWords(snippet: ChatSnippet): string | undefined {
  if (snippet.type === "textMessageEvent") return snippet.displayMessage;
  if (snippet.type === "memberMilestoneChatEvent") return snippet.memberMilestoneChatDetails?.userComment;
  const paid = snippet.type === "superChatEvent" ? snippet.superChatDetails : undefined;
  return paid?.userComment ? `${paid.amountDisplayString}: ${paid.userComment}` : undefined;
}

/** From `page` on, or the newest without one. `waitMs` is how long YouTube asks to be left alone. */
export async function listChatMessages(
  token: string,
  liveChatId: string,
  page?: string,
): Promise<{ messages: ChatMessage[]; waitMs: number; next?: string }> {
  const data = await yt(
    token,
    `/liveChat/messages?liveChatId=${encodeURIComponent(liveChatId)}&part=snippet,authorDetails&maxResults=200${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`,
    { signal: AbortSignal.timeout(CHAT_TIMEOUT_MS) },
  );
  const messages: ChatMessage[] = (data.items ?? []).flatMap(
    (item: {
      id: string;
      snippet: ChatSnippet;
      authorDetails: { channelId: string; displayName: string };
    }) => {
      const text = viewerWords(item.snippet);
      if (!text) return [];
      return {
        id: item.id,
        ts: Date.parse(item.snippet.publishedAt),
        author: item.authorDetails.channelId,
        name: item.authorDetails.displayName,
        text,
      };
    },
  );
  return { messages, waitMs: data.pollingIntervalMillis ?? 0, next: data.nextPageToken };
}

export function isBroadcastOpen(broadcast: Broadcast | undefined): broadcast is Broadcast {
  return !!broadcast && !["complete", "revoked"].includes(broadcast.status.lifeCycleStatus);
}

/** Made when the stream arrived, not set up ahead for a later time. */
export function isMadeOnTheSpot({ snippet }: Broadcast): boolean {
  return Math.abs(Date.parse(snippet.scheduledStartTime) - Date.parse(snippet.publishedAt ?? "")) < 2 * 60_000;
}

const STRAY_MS = 10 * 60_000;

/** A create that timed out may still have gone through: that broadcast is used, not joined by a second. */
export async function findStrayBroadcast(token: string, spec: BroadcastSpec, streamId: string): Promise<string | null> {
  const data = await yt(
    token,
    "/liveBroadcasts?part=id,snippet,status,contentDetails&broadcastStatus=upcoming&maxResults=25",
  );
  const stray = (data.items as Broadcast[] | undefined)?.find(
    (b) =>
      b.snippet.title === noAngles(spec.title) &&
      b.status.privacyStatus === spec.privacy &&
      (b.contentDetails.boundStreamId ?? streamId) === streamId &&
      Date.now() - Date.parse(b.snippet.publishedAt ?? "") < STRAY_MS &&
      isMadeOnTheSpot(b),
  );
  return stray?.id ?? null;
}

/** YouTube refuses a title or description with either angle bracket. */
const noAngles = (text: string) => text.replace(/[<>]/g, "");

export async function insertBroadcast(token: string, spec: BroadcastSpec): Promise<string> {
  const created = await yt(token, "/liveBroadcasts?part=snippet,status,contentDetails", {
    method: "POST",
    body: JSON.stringify({
      snippet: {
        title: noAngles(spec.title),
        description: noAngles(spec.description),
        scheduledStartTime: spec.scheduledStart,
      },
      status: { privacyStatus: spec.privacy, selfDeclaredMadeForKids: spec.madeForKids },
      contentDetails: {
        enableAutoStart: true,
        enableAutoStop: true,
        latencyPreference: "low",
        enableEmbed: spec.embeddable,
        enableDvr: spec.dvr,
        monitorStream: { enableMonitorStream: false },
      },
    }),
  });
  return created.id;
}

export async function updateBroadcast(token: string, current: Broadcast, spec: BroadcastSpec) {
  const upcoming = ["created", "ready"].includes(current.status.lifeCycleStatus);
  const start = upcoming ? spec.scheduledStart : current.snippet.scheduledStartTime;
  // YouTube rejects a past start on an upcoming broadcast, so the snippet is left alone
  // rather than moving it; title and description then go through videos.update.
  const stale =
    upcoming && start === current.snippet.scheduledStartTime && Date.parse(start) <= Date.now();
  const body: Record<string, unknown> = {
    id: current.id,
    ...(stale
      ? {}
      : { snippet: { title: noAngles(spec.title), description: noAngles(spec.description), scheduledStartTime: start } }),
    status: { privacyStatus: spec.privacy, selfDeclaredMadeForKids: spec.madeForKids },
  };
  if (upcoming) {
    body.contentDetails = {
      ...current.contentDetails,
      enableAutoStart: true,
      enableAutoStop: true,
      latencyPreference: "low",
      enableEmbed: spec.embeddable,
      enableDvr: spec.dvr,
    };
  }
  const parts = [...(stale ? [] : ["snippet"]), "status", ...(upcoming ? ["contentDetails"] : [])];
  await yt(token, `/liveBroadcasts?part=${parts.join(",")}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function bindBroadcast(token: string, id: string, streamId: string) {
  await yt(token, `/liveBroadcasts/bind?part=id,contentDetails&id=${id}&streamId=${streamId}`, {
    method: "POST",
  });
}

/** Without a stream a broadcast that has not started cannot start itself. The next live binds it again. */
export async function unbindBroadcast(token: string, id: string) {
  await yt(token, `/liveBroadcasts/bind?part=id&id=${id}`, { method: "POST" });
}

export async function completeBroadcast(token: string, id: string) {
  await yt(token, `/liveBroadcasts/transition?part=id&broadcastStatus=complete&id=${id}`, {
    method: "POST",
  });
}

export async function deleteBroadcast(token: string, id: string) {
  await yt(token, `/liveBroadcasts?id=${id}`, { method: "DELETE" });
}

export async function setThumbnail(token: string, videoId: string, image: Blob, type: string) {
  const res = await fetch(`${UPLOAD}/thumbnails/set?videoId=${videoId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": type },
    body: image,
    signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`YouTube thumbnails.set ${res.status}: ${await res.text()}`);
}

const MUSIC_CATEGORY_ID = "10";
const LANGUAGE = "en";

/** videos.update replaces the whole snippet, so everything read is sent back. */
export async function setVideoMetadata(
  token: string,
  videoId: string,
  next: { title: string; description: string; tags: string[] },
) {
  const data = await yt(token, `/videos?part=snippet&id=${videoId}`);
  const snippet = data.items?.[0]?.snippet;
  if (!snippet) throw new Error("YouTube video not found");
  await yt(token, "/videos?part=snippet", {
    method: "PUT",
    body: JSON.stringify({
      id: videoId,
      snippet: {
        title: noAngles(next.title),
        description: noAngles(next.description),
        defaultLanguage: LANGUAGE,
        defaultAudioLanguage: LANGUAGE,
        categoryId: MUSIC_CATEGORY_ID,
        tags: next.tags.length ? next.tags : snippet.tags,
      },
    }),
  });
}

export async function setPaidPromotion(token: string, videoId: string, paid: boolean) {
  await yt(token, "/videos?part=paidProductPlacementDetails", {
    method: "PUT",
    body: JSON.stringify({ id: videoId, paidProductPlacementDetails: { hasPaidProductPlacement: paid } }),
  });
}

export type Playlist = { id: string; title: string };

/** The first 50, which is all one page holds. */
export async function listPlaylists(token: string): Promise<Playlist[]> {
  const data = await yt(token, "/playlists?part=snippet&mine=true&maxResults=50");
  return (data.items ?? []).map((item: { id: string; snippet: { title: string } }) => ({
    id: item.id,
    title: item.snippet.title,
  }));
}

export const isPlaylistId = (value: string) => /^[\w-]{1,64}$/.test(value);

export async function addToPlaylist(token: string, playlistId: string, videoId: string) {
  await yt(token, "/playlistItems?part=snippet", {
    method: "POST",
    body: JSON.stringify({
      snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } },
    }),
  });
}

export async function sendChatMessage(token: string, liveChatId: string, text: string) {
  await yt(token, "/liveChat/messages?part=snippet", {
    method: "POST",
    body: JSON.stringify({
      snippet: { liveChatId, type: "textMessageEvent", textMessageDetails: { messageText: text } },
    }),
  });
}
