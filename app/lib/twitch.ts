import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "../../lib/supabase-admin";
import { TWITCH_LABELS, cleanTwitchTags, cleanTwitchTitle } from "./live-network";

// Sets stream details and reads chat. Twitch's terms forbid pointing viewers elsewhere,
// so nothing is ever posted to chat.
export const TWITCH_OAUTH_COOKIE = "tw-oauth";
const OAUTH = "https://id.twitch.tv/oauth2";
const API = "https://api.twitch.tv/helix";
const SCOPE = "channel:manage:broadcast user:read:chat user:bot channel:bot";
// Messages, and the notices that carry a viewer's own words (resubscriptions). Same scope.
const CHAT_TYPES = ["channel.chat.message", "channel.chat.notification"];
// Twitch only calls public HTTPS, so previews and local servers share the production address.
const TWITCH_WEBHOOK_URL = "https://peytspencer.com/api/live/twitch";
const MESSAGE_MAX_AGE_MS = 10 * 60_000;
const CALL_TIMEOUT_MS = 5000;
// Twitch requires a login to be validated on start and hourly after that.
const VALIDATE_EVERY_MS = 60 * 60_000;
// Stands in for the tokens of a login Twitch has ended. The row stays so the admin page can ask again.
const ENDED = "ended";

type Account = { access_token: string; refresh_token: string; user_id: string; login: string };
type Tokens = { access_token: string; refresh_token: string };

export function isTwitchConfigured(): boolean {
  return !!(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);
}

function credentials() {
  if (!isTwitchConfigured()) throw new Error("TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET are not set");
  return { id: process.env.TWITCH_CLIENT_ID!, secret: process.env.TWITCH_CLIENT_SECRET! };
}

export function twitchRedirectUri(request: Request): string {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  return `${proto}://${host}/api/admin/twitch/callback`;
}

export function twitchAuthUrl(state: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: credentials().id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    force_verify: "true",
    state,
  });
  return `${OAUTH}/authorize?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const { id, secret } = credentials();
  const res = await fetch(`${OAUTH}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...body }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  const data = await res.json();
  if (!res.ok) {
    throw Object.assign(new Error(`Twitch token ${res.status}: ${data.message}`), { status: res.status });
  }
  return data;
}

function send(accessToken: string, path: string, init: RequestInit = {}) {
  return fetch(`${API}${path}`, {
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Client-Id": credentials().id,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

async function getAccount(): Promise<Account | null> {
  const { data, error } = await supabaseAdmin
    .from("twitch_account")
    .select("access_token, refresh_token, user_id, login")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data as Account | null;
}

/** A new token for the login, or null when Twitch has ended it (disconnected, password changed). */
async function refresh(account: Account): Promise<Account | null> {
  let tokens: Tokens;
  try {
    tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: account.refresh_token });
  } catch (e) {
    // Another request may have rotated the token first.
    const latest = await getAccount();
    if (!latest || latest.refresh_token === ENDED) return null;
    if (latest.refresh_token !== account.refresh_token) return latest;
    const { status, message } = e as Error & { status?: number };
    if (status !== 401 && !(status === 400 && /invalid refresh token/i.test(message))) throw e;
    await saveTokens({ access_token: ENDED, refresh_token: ENDED }, [account.refresh_token]);
    return null;
  }
  // Over ENDED too: a request that lost the race may have written it, and this success outranks that.
  await saveTokens(tokens, [account.refresh_token, ENDED]);
  return { ...account, access_token: tokens.access_token, refresh_token: tokens.refresh_token };
}

async function saveTokens({ access_token, refresh_token }: Tokens, over: string[]) {
  const { error } = await supabaseAdmin
    .from("twitch_account")
    .update({ access_token, refresh_token, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .in("refresh_token", over);
  if (error) throw error;
}

// Per server instance, so a cold start validates before first use.
let validated: { token: string; at: number } | null = null;

async function validate(account: Account): Promise<Account | null> {
  if (validated?.token === account.access_token && Date.now() - validated.at < VALIDATE_EVERY_MS) return account;
  const res = await fetch(`${OAUTH}/validate`, {
    headers: { Authorization: `OAuth ${account.access_token}` },
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  }).catch(() => null);
  if (res?.status === 401) return refresh(account);
  // Anything else unexpected is Twitch's trouble, not the login's: carry on and ask again next time.
  if (res?.ok) validated = { token: account.access_token, at: Date.now() };
  return account;
}

const CHANNEL_KEPT_MS = 60_000;
let channel: { id: string | undefined; at: number } | null = null;

/** Whether a chat message is from the connected channel. The login is read once a minute, not per message. */
export async function isConnectedChannel(broadcasterId: string): Promise<boolean> {
  if (!channel || Date.now() - channel.at >= CHANNEL_KEPT_MS) {
    channel = { id: (await getAccount())?.user_id, at: Date.now() };
  }
  return channel.id === broadcasterId;
}

/** The login with a validated token, or null when there is none to use. */
async function getSession(): Promise<Account | null> {
  const account = await getAccount();
  if (!account || account.refresh_token === ENDED) return null;
  return validate(account);
}

/** Validates now, whatever was checked before. */
export async function checkTwitchLogin() {
  if (!isTwitchConfigured()) return;
  validated = null;
  await getSession();
}

/** Asks Twitch now whether the login is accepted. False without one; throws when refused or unreachable. */
export async function probeTwitch(): Promise<boolean> {
  if (!isTwitchConfigured()) return false;
  const account = await getAccount();
  if (!account) return false;
  if (account.refresh_token === ENDED) throw Object.assign(new Error("Twitch login ended"), { auth: true });
  await helix(account, "/users");
  return true;
}

async function helix(account: Account, path: string, init?: RequestInit) {
  let res = await send(account.access_token, path, init);
  if (res.status === 401) {
    const renewed = await refresh(account);
    if (!renewed) throw new Error("Twitch was disconnected. Connect it again.");
    // Later calls in the same job use the new tokens.
    Object.assign(account, renewed);
    res = await send(account.access_token, path, init);
  }
  if (!res.ok) {
    const message = `Twitch ${init?.method || "GET"} ${path.split("?")[0]} ${res.status}: ${await res.text()}`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  return res.status === 204 ? null : res.json();
}

export async function connectTwitch(code: string, redirectUri: string) {
  const tokens = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
  const res = await send(tokens.access_token, "/users");
  const user = res.ok ? (await res.json()).data?.[0] : null;
  if (!user) throw new Error(`Twitch user lookup failed (${res.status})`);
  const { error } = await supabaseAdmin.from("twitch_account").upsert({
    id: 1,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    user_id: user.id,
    login: user.login,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function disconnectTwitch() {
  // Best effort: a Twitch outage must not block disconnecting.
  await removeTwitchChat().catch((e) => console.error("[twitch] remove chat subscription:", e.message));
  const { error } = await supabaseAdmin.from("twitch_account").delete().eq("id", 1);
  if (error) throw error;
}

/** `reconnect`: Twitch ended the login, so it has to be connected again. */
export async function getTwitchState(): Promise<{ configured: boolean; login: string | null; reconnect: boolean }> {
  let account = await getAccount();
  if (account && account.refresh_token !== ENDED && isTwitchConfigured()) {
    // A Twitch outage must not break the admin page.
    account = await validate(account).then(
      (valid) => valid ?? { ...account!, refresh_token: ENDED },
      (e) => (console.error("[twitch] validate:", e.message), account),
    );
  }
  const ended = account?.refresh_token === ENDED;
  return { configured: isTwitchConfigured(), login: ended ? null : (account?.login ?? null), reconnect: ended };
}

/** Id of the stream on air, or null when off air or not connected. */
export async function getTwitchStreamId(): Promise<string | null> {
  if (!isTwitchConfigured()) return null;
  const account = await getSession();
  if (!account) return null;
  const body = await helix(account, `/streams?user_id=${account.user_id}`);
  return body.data?.[0]?.id ?? null;
}

let musicId: string | undefined;

async function musicCategoryId(account: Account): Promise<string | undefined> {
  if (musicId) return musicId;
  const body = await helix(account, "/search/categories?query=Music&first=20");
  musicId = body.data?.find((c: { name: string }) => c.name === "Music")?.id;
  return musicId;
}

export type TwitchExtras = {
  /** Send these even when empty: the owner just cleared them. */
  labelsChanged?: boolean;
  brandedChanged?: boolean;
  /** Collects what Twitch refused. */
  warnings?: string[];
};

export async function updateTwitchChannel(
  details: { title: string; tags: string[]; twitch_labels?: string[]; paid_promotion?: boolean },
  extras: TwitchExtras = {},
) {
  if (!isTwitchConfigured()) return;
  const account = await getSession();
  if (!account) return;
  const tags = cleanTwitchTags(details.tags);
  const patch = (body: object) =>
    helix(account, `/channels?broadcaster_id=${account.user_id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  await patch({
    title: cleanTwitchTitle(details.title),
    game_id: await musicCategoryId(account),
    broadcaster_language: "en",
    ...(tags.length ? { tags } : {}),
  });
  // Sent apart, so a refusal never costs the title.
  const optional = async (name: string, body: object) =>
    patch(body).catch((error) => {
      console.error(`[twitch] ${name}:`, error.message);
      extras.warnings?.push(`Twitch did not take the ${name}. ${error.message}`);
    });
  const labels = details.twitch_labels ?? [];
  if (labels.length || extras.labelsChanged) {
    await optional("content labels", {
      content_classification_labels: TWITCH_LABELS.map(({ id }) => ({ id, is_enabled: labels.includes(id) })),
    });
  }
  if (details.paid_promotion || extras.brandedChanged) {
    await optional("paid promotion label", { is_branded_content: !!details.paid_promotion });
  }
}

// Derived, so there is no extra variable to set. Twitch wants 10 to 100 characters.
function webhookSecret(): string {
  return createHmac("sha256", credentials().secret).update("eventsub-webhook").digest("hex");
}

/** True when Twitch signed this body within the last ten minutes. */
export function isTwitchMessage(headers: Headers, body: string): boolean {
  const id = headers.get("twitch-eventsub-message-id");
  const timestamp = headers.get("twitch-eventsub-message-timestamp");
  const signature = headers.get("twitch-eventsub-message-signature");
  if (!id || !timestamp || !signature) return false;
  const expected = Buffer.from(
    `sha256=${createHmac("sha256", webhookSecret()).update(id + timestamp + body).digest("hex")}`,
  );
  const provided = Buffer.from(signature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return false;
  return Math.abs(Date.now() - Date.parse(timestamp)) <= MESSAGE_MAX_AGE_MS;
}

let appToken: { token: string; expires: number } | null = null;

async function appCall(path: string, init?: RequestInit, retry = true): Promise<Response> {
  if (!appToken || appToken.expires <= Date.now() + 60_000) {
    const { id, secret } = credentials();
    const res = await fetch(`${OAUTH}/token`, {
      method: "POST",
      body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Twitch app token ${res.status}: ${data.message}`);
    appToken = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  }
  const res = await send(appToken.token, path, init);
  if (res.status !== 401 || !retry) return res;
  appToken = null;
  return appCall(path, init, false);
}

type Subscription = {
  id: string;
  status: string;
  condition: { broadcaster_user_id: string };
  transport: { callback?: string };
};

async function chatSubscriptions(type: string): Promise<Subscription[]> {
  const res = await appCall(`/eventsub/subscriptions?type=${type}`);
  if (!res.ok) throw new Error(`Twitch subscriptions ${res.status}: ${await res.text()}`);
  const body: { data: Subscription[] } = await res.json();
  return body.data.filter((s) => s.transport.callback === TWITCH_WEBHOOK_URL);
}

async function deleteSubscription(id: string) {
  const res = await appCall(`/eventsub/subscriptions?id=${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Twitch unsubscribe ${res.status}: ${await res.text()}`);
}

/** Subscribes to the channel's chat unless working subscriptions already exist. */
export async function ensureTwitchChat() {
  if (!isTwitchConfigured()) return;
  const account = await getAccount();
  if (!account || account.refresh_token === ENDED) return;
  for (const type of CHAT_TYPES) await ensureSubscription(type, account.user_id);
}

async function ensureSubscription(type: string, userId: string) {
  const existing = await chatSubscriptions(type);
  const working = existing.some(
    (s) =>
      s.condition.broadcaster_user_id === userId &&
      (s.status === "enabled" || s.status === "webhook_callback_verification_pending"),
  );
  if (working) return;
  // Revoked, failed or another account's: Twitch keeps them until deleted.
  for (const s of existing) await deleteSubscription(s.id);
  const res = await appCall("/eventsub/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      type,
      version: "1",
      condition: { broadcaster_user_id: userId, user_id: userId },
      transport: { method: "webhook", callback: TWITCH_WEBHOOK_URL, secret: webhookSecret() },
    }),
  });
  // 409: another server instance got there first.
  if (!res.ok && res.status !== 409) throw new Error(`Twitch subscribe ${res.status}: ${await res.text()}`);
}

async function removeTwitchChat() {
  if (!isTwitchConfigured()) return;
  for (const type of CHAT_TYPES) {
    for (const s of await chatSubscriptions(type)) await deleteSubscription(s.id);
  }
}
