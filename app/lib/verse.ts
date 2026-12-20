import "server-only";
import { cache } from "react";
import { GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { supabaseAdmin } from "../../lib/supabase-admin";
import { listAll } from "../api/shared/moments";
import { s3, s3Bucket } from "../api/shared/s3";
import { TRACK_DATA } from "../data/tracks";
import { isValidToken } from "./sign";

export const SITE_URL = "https://peytspencer.com";
export const VERSE_PREFIX = "verses/";
export const MAX_VERSE_BYTES = 1024 * 1024 * 1024;
const SIGN_TTL = 6 * 60 * 60;

export type VerseInvite = {
  token: string;
  name: string;
  song: string;
  line: string;
  active: boolean;
  downloads: number;
  created_at: string;
};

export type VerseSong = { id: string; title: string; cover: string; duration: number };

const INSTRUMENTAL_IDS = ["best-foot-forward"];

const beatKeys = new Map<string, string>();

export async function findBeatWavKey(songId: string) {
  const known = beatKeys.get(songId);
  if (known) return known;
  const res = await s3!.send(new ListObjectsV2Command({ Bucket: s3Bucket!, Prefix: "instrumentals/" }));
  const key = res.Contents?.find((o) => o.Key?.endsWith(`/${songId}.wav`))?.Key;
  if (!key) return null;
  beatKeys.set(songId, key);
  return key;
}

export const versePrefixFor = (token: string) => `${VERSE_PREFIX}${token}/`;

export function getVerseSong(id: string): VerseSong | null {
  if (!INSTRUMENTAL_IDS.includes(id)) return null;
  const track = TRACK_DATA.find((t) => t.id === id);
  if (!track || !track.thumbnail || !track.duration) return null;
  return { id, title: track.title, cover: track.thumbnail, duration: track.duration };
}

export const verseSongs = (): VerseSong[] =>
  INSTRUMENTAL_IDS.flatMap((id) => getVerseSong(id) ?? []);

export const getActiveInvite = cache(async (token: string): Promise<VerseInvite | null> => {
  if (!isValidToken(token)) return null;
  const { data } = await supabaseAdmin
    .from("verse_invites")
    .select("*")
    .eq("token", token)
    .eq("active", true)
    .maybeSingle();
  const invite = (data as VerseInvite | null) ?? null;
  return invite && getVerseSong(invite.song) ? invite : null;
});

export type VerseUpload = {
  key: string;
  fileName: string;
  size: number;
  uploadedAt: string | null;
  playUrl: string;
  downloadUrl: string;
};

export const verseFileName = (key: string, token: string) =>
  key.slice(versePrefixFor(token).length).replace(/^\d+-/, "");

function signGet(key: string, disposition?: string) {
  return getSignedUrl(
    s3!,
    new GetObjectCommand({ Bucket: s3Bucket!, Key: key, ResponseContentDisposition: disposition }),
    { expiresIn: SIGN_TTL },
  );
}

export async function listVerseUploads(): Promise<Record<string, VerseUpload[]>> {
  const objects = await listAll(VERSE_PREFIX);
  const byToken: Record<string, VerseUpload[]> = {};
  for (const o of objects.sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0))) {
    const token = o.key.split("/")[1];
    if (!token || !isValidToken(token)) continue;
    const fileName = verseFileName(o.key, token);
    (byToken[token] ??= []).push({
      key: o.key,
      fileName,
      size: o.size,
      uploadedAt: o.lastModified?.toISOString() ?? null,
      playUrl: await signGet(o.key),
      downloadUrl: await signGet(o.key, `attachment; filename="${fileName.replace(/"/g, "")}"`),
    });
  }
  return byToken;
}

export async function listInvites(): Promise<VerseInvite[]> {
  const { data } = await supabaseAdmin
    .from("verse_invites")
    .select("*")
    .order("created_at", { ascending: false });
  return (data as VerseInvite[] | null) ?? [];
}
