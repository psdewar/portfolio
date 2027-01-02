import { supabaseAdmin } from "../../lib/supabase-admin";
import { CHAT_TIMEOUT_MS, type ChatMessage } from "./live-chat";

// Instagram API with Instagram Login: no Facebook Page involved.
const HOST = "https://graph.instagram.com";
const API = `${HOST}/v27.0`;
const DAY = 24 * 60 * 60 * 1000;
const LIFETIME = 60 * DAY;

type Account = {
  access_token: string;
  user_id: string;
  username: string;
  expires_at: string;
  updated_at: string;
};

export class InstagramError extends Error {
  constructor(message: string, readonly status: number, readonly code?: number, readonly subcode?: number) {
    super(message);
  }
}

async function call<T>(url: string, token: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const detail = data.error?.error_user_msg || data.error?.message || "request failed";
    throw new InstagramError(`Instagram: ${detail}`, res.status, data.error?.code);
  }
  return data as T;
}

async function refreshToken(token: string) {
  const url = new URL(`${HOST}/refresh_access_token`);
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  const data = await call<{ access_token: string; expires_in: number }>(
    url.toString(),
    token,
    AbortSignal.timeout(CHAT_TIMEOUT_MS),
  );
  return {
    token: data.access_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
  };
}

async function readAccount(): Promise<Account | null> {
  const { data, error } = await supabaseAdmin
    .from("instagram_account")
    .select("access_token, user_id, username, expires_at, updated_at")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function writeAccount(account: Account) {
  const { error } = await supabaseAdmin.from("instagram_account").upsert({ id: 1, ...account });
  if (error) throw new Error(error.message);
}

// Returns null when nothing is connected. Refreshes a token older than a day.
export async function instagramAccount(): Promise<Account | null> {
  const account = await readAccount();
  if (!account) return null;
  const stale = Date.now() - Date.parse(account.updated_at) > DAY;
  if (!stale || Date.parse(account.expires_at) <= Date.now()) return account;
  try {
    const next = await refreshToken(account.access_token);
    const fresh = {
      ...account,
      access_token: next.token,
      expires_at: next.expiresAt,
      updated_at: new Date().toISOString(),
    };
    await writeAccount(fresh);
    return fresh;
  } catch (error) {
    console.error("[instagram] token refresh failed:", error instanceof Error ? error.message : error);
    return account;
  }
}

export async function connectInstagram(pasted: string) {
  type Me = { user_id: string; username: string };
  const body = await call<Me & { data?: Me[] }>(`${API}/me?fields=user_id,username`, pasted);
  const me = body.data?.[0] ?? body;
  // A token under a day old cannot be refreshed yet; it then has about 60 days.
  const next = await refreshToken(pasted).catch(() => ({
    token: pasted,
    expiresAt: new Date(Date.now() + LIFETIME).toISOString(),
  }));
  await writeAccount({
    access_token: next.token,
    user_id: String(me.user_id),
    username: me.username,
    expires_at: next.expiresAt,
    updated_at: new Date().toISOString(),
  });
  return { username: me.username, expiresAt: next.expiresAt };
}

export async function disconnectInstagram() {
  const { error } = await supabaseAdmin.from("instagram_account").delete().eq("id", 1);
  if (error) throw new Error(error.message);
}

export type LiveSetup = { id: string; timestamp: string };

/** Includes setups that never aired, practice ones too. */
export async function listLiveSetups(token: string, signal: AbortSignal): Promise<LiveSetup[]> {
  const body = await call<{ data?: LiveSetup[] }>(
    `${API}/me/live_media?fields=id,timestamp`,
    token,
    signal,
  );
  return body.data ?? [];
}

export type LiveComment = {
  id: string;
  text?: string;
  timestamp: string;
  username?: string;
  from?: { id?: string; username?: string };
};

/** One page, which Meta caps at 50 and returns newest first. Oldest first here. */
export async function listLiveMediaComments(
  token: string,
  mediaId: string,
  signal: AbortSignal,
): Promise<ChatMessage[]> {
  const body = await call<{ data?: LiveComment[] }>(
    `${API}/${mediaId}/comments?fields=id,text,timestamp,username,from&limit=50`,
    token,
    signal,
  );
  return commentMessages(body.data ?? []);
}

/** The same from either login, so the chat server knows a comment seen twice. Oldest first. */
export function commentMessages(comments: LiveComment[]): ChatMessage[] {
  return comments
    .map((comment) => {
      const username = comment.from?.username || comment.username;
      return {
        id: comment.id,
        ts: Date.parse(comment.timestamp),
        // Chosen as the webhook forwarder chooses, so one mute covers both.
        author: comment.from?.id || username || "unknown",
        name: username || "Instagram viewer",
        text: comment.text ?? "",
      };
    })
    .sort((a, b) => a.ts - b.ts);
}
