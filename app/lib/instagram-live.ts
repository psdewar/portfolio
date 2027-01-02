import { supabaseAdmin } from "../../lib/supabase-admin";
import { PLATFORM_TIMEOUT_MS } from "./live-chat";
import { commentMessages, instagramAccount, InstagramError, type LiveComment, type LiveSetup } from "./instagram";

// Instagram Live API: a system user token, apart from the comment token in instagram.ts.
const API = "https://graph.facebook.com/v27.0";

export type InstagramLiveAccount = {
  token: string;
  userId: string;
  username: string;
  savedAt: number;
  /** The last comment read with this token failed. */
  commentsOnBackup: boolean;
  /** The last try to make a live was refused. */
  refused: boolean;
};

/** Migration 024 has not run: the site behaves as it did before it. */
export const isMissingTable = (error: { code?: string }) => error.code === "42P01" || error.code === "PGRST205";

async function call<T>(
  path: string,
  token: string,
  form?: Record<string, string>,
  signal = AbortSignal.timeout(PLATFORM_TIMEOUT_MS),
): Promise<T> {
  const res = await fetch(`${API}/${path}`, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}` },
    body: form && new URLSearchParams(form),
    cache: "no-store",
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) {
    const { message, code, error_subcode: subcode } = data?.error ?? {};
    // A reply that cannot be read is no answer, whatever its status says.
    const status = !data && res.ok ? 502 : res.status;
    throw new InstagramError(`Instagram: ${message || "request failed"}`, status, code, subcode);
  }
  return data as T;
}

/** Null without a saved token. Throws the database's own error. */
export async function instagramLiveAccount(): Promise<InstagramLiveAccount | null> {
  const { data, error } = await supabaseAdmin
    .from("instagram_live_account")
    .select("access_token, user_id, username, updated_at, comments_primary_next_at, refused_at")
    .eq("id", 1)
    .maybeSingle();
  if (error && !isMissingTable(error)) throw error;
  if (!data) return null;
  return {
    token: data.access_token,
    userId: data.user_id,
    username: data.username,
    savedAt: Date.parse(data.updated_at),
    commentsOnBackup: data.comments_primary_next_at != null,
    refused: data.refused_at != null,
  };
}

/** Saved only when it reaches the Instagram account, the same one comments are read from. */
export async function saveInstagramLiveToken(token: string) {
  type Assigned = { data?: { id: string; username: string }[] };
  // Not me/accounts: that lists Pages, and the account needs none.
  const [assigned, comments] = await Promise.all([
    call<Assigned>("me/assigned_instagram_accounts?fields=id,username&limit=100", token),
    instagramAccount(),
  ]);
  const reached = assigned.data ?? [];
  if (!reached.length) throw new Error("This token does not reach an Instagram account");
  const wanted = comments?.username.toLowerCase();
  const match = wanted ? reached.find((a) => a.username.toLowerCase() === wanted) : reached[0];
  if (!match) throw new Error(`This token reaches @${reached[0].username}, not @${comments?.username}`);
  if (!wanted && reached.length > 1) throw new Error("Connect Instagram comments first, to choose the account");
  const { error } = await supabaseAdmin.from("instagram_live_account").upsert({
    id: 1,
    refused_at: null,
    access_token: token,
    user_id: String(match.id),
    username: match.username,
    updated_at: new Date().toISOString(),
    // A new token is tried at once.
    comments_primary_next_at: null,
    comments_next_at: null,
  });
  if (error) throw new Error(isMissingTable(error) ? "Run migration 024 first" : error.message);
  return { username: match.username };
}

/** A read with the token, which throws when Instagram refuses it. */
export async function probeInstagramLive(account: InstagramLiveAccount) {
  await call(`${account.userId}?fields=username`, account.token);
}

// As long as a dropped live counts as the same one.
const OPEN_MS = 30 * 60_000;

/** Removing the token under a live would leave nothing that can end it. */
async function refuseDuringLive() {
  const { data, error } = await supabaseAdmin.from("instagram_live_videos").select("state, run_since, updated_at");
  if (error && !isMissingTable(error)) throw new Error("Could not check for a live. Try again.");
  const open = data?.some(
    (row) =>
      (row.state === "preview" || row.state === "started") &&
      Number(row.run_since) !== -1 &&
      Date.parse(row.updated_at) > Date.now() - OPEN_MS,
  );
  if (open) throw new Error("A live is on Instagram. End it first");
}

export async function removeInstagramLiveToken() {
  await refuseDuringLive();
  const { error } = await supabaseAdmin.from("instagram_live_account").delete().eq("id", 1);
  if (error && !isMissingTable(error)) throw new Error(error.message);
}

/** Instagram saying no to a new live, apart from not answering. `null`: the last one was made. */
export async function noteInstagramRefused(error: unknown) {
  const { status, code } = (error ?? {}) as { status?: number; code?: number };
  if (error && !(status && status >= 400 && status < 500 && status !== 429 && ![4, 17, 32, 613].includes(code ?? 0))) return;
  const { error: failed } = await supabaseAdmin
    .from("instagram_live_account")
    .update({ refused_at: error ? new Date().toISOString() : null })
    .eq("id", 1);
  if (failed) console.error("[instagram] note refusal:", failed.message);
}

/** True while the last try to make a live was refused. */
export async function instagramRefused(): Promise<boolean> {
  const { data } = await supabaseAdmin.from("instagram_live_account").select("refused_at").eq("id", 1).maybeSingle();
  return !!data?.refused_at;
}

// Instagram takes 5 seconds on a good day. Inside the relay route's 60, with what follows.
const CREATE_TIMEOUT_MS = 35_000;

export async function createInstagramLive(account: InstagramLiveAccount, title: string, practice: boolean) {
  const live = await call<{ id: string; ingest_url: string; ingest_key: string }>(
    `${account.userId}/live_media`,
    account.token,
    { title, is_practice: String(practice) },
    AbortSignal.timeout(CREATE_TIMEOUT_MS),
  );
  return { id: live.id, streamUrl: `${live.ingest_url}${live.ingest_key}` };
}

/** STOPPED and EXPIRED are final. `isPublic` is the only proof that a live is not practice. */
export async function readInstagramLive(token: string, id: string) {
  const live = await call<{ live_status?: string; ingest_is_ready_to_start?: boolean; live_url?: string }>(
    `${id}?fields=live_status,ingest_is_ready_to_start,live_url`,
    token,
  );
  if (!live.live_status) throw new InstagramError("Instagram: no live status", 200);
  return {
    status: live.live_status,
    final: live.live_status === "STOPPED" || live.live_status === "EXPIRED",
    ready: !!live.ingest_is_ready_to_start,
    isPublic: !!live.live_url,
  };
}

/** Meta deleted it, which it does to a live that never started after about a day. */
export function isInstagramLiveGone(error: unknown) {
  const { code, subcode } = error as { code?: number; subcode?: number };
  return code === 100 && subcode === 33;
}

export async function setInstagramLive(token: string, id: string, status: "started" | "ended") {
  await call(id, token, { status });
}

/** Includes lives started by hand. */
export async function listUnifiedLiveSetups(account: InstagramLiveAccount, signal: AbortSignal): Promise<LiveSetup[]> {
  const path = `${account.userId}/live_media?fields=id,timestamp`;
  return (await call<{ data?: LiveSetup[] }>(path, account.token, undefined, signal)).data ?? [];
}

/** Top-level comments only, one page of up to 50. */
export async function listUnifiedComments(token: string, liveId: string, signal: AbortSignal) {
  const path = `${liveId}/comments?fields=id,text,timestamp,username,from&limit=50`;
  return commentMessages((await call<{ data?: LiveComment[] }>(path, token, undefined, signal)).data ?? []);
}
