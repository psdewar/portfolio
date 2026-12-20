import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { checkRateLimit, getClientIP } from "../../../../shared/rate-limit";
import { fetchVps, passthroughVpsHeaders } from "../../../../shared/audio-utils";
import { s3, s3Bucket } from "../../../../shared/s3";
import { supabaseAdmin } from "../../../../../../lib/supabase-admin";
import { findBeatWavKey, getActiveInvite, getVerseSong } from "../../../../../lib/verse";
import { MAX_DOWNLOADS } from "../../../../../lib/verse-limits";

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string; format: string }> },
) {
  const { token, format } = await params;
  if (format !== "mp3" && format !== "wav") return new NextResponse("Not found", { status: 404 });

  const invite = await getActiveInvite(token);
  const song = invite && getVerseSong(invite.song);
  if (!invite || !song) return new NextResponse("Not found", { status: 404 });

  const rate = checkRateLimit(getClientIP(request), "verse-stream", { windowMs: 60 * 60 * 1000, maxRequests: 600 });
  if (!rate.allowed) {
    return new NextResponse("Too many streaming requests", { status: 429 });
  }

  if (format === "wav") {
    if (invite.downloads >= MAX_DOWNLOADS) return new NextResponse("Not found", { status: 404 });
    const key = await findBeatWavKey(song.id);
    if (!key) return new NextResponse("Not found", { status: 404 });
    const { data } = await supabaseAdmin.rpc("verse_take_download", { p_token: token, p_max: MAX_DOWNLOADS });
    if (data !== true) return new NextResponse("Not found", { status: 404 });
    const fileName = `Peyt Spencer - ${song.title} (Instrumental).wav`.replace(/["\\]/g, "");
    const url = await getSignedUrl(
      s3!,
      new GetObjectCommand({
        Bucket: s3Bucket!,
        Key: key,
        ResponseContentDisposition: `attachment; filename="${fileName}"`,
      }),
      { expiresIn: 900 },
    );
    return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
  }

  const range = request.headers.get("range");
  const response = await fetchVps(`instrumentals/${song.id}.mp3`, range ? { Range: range } : {});
  if (!response.ok && response.status !== 206) {
    return new NextResponse("Not found", { status: 404 });
  }
  const headers = passthroughVpsHeaders(response, "audio/mpeg");
  headers.set("Cache-Control", "private, max-age=3600");
  return new NextResponse(response.body, { status: response.status, headers });
}

export function HEAD() {
  return new NextResponse(null, { status: 405, headers: { Allow: "GET", "Content-Length": "0" } });
}
