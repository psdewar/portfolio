import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIP } from "../../../../shared/rate-limit";
import { fetchVps, passthroughVpsHeaders } from "../../../../shared/audio-utils";
import { supabaseAdmin } from "../../../../../../lib/supabase-admin";
import { getActiveInvite, getVerseSong } from "../../../../../lib/verse";
import { MAX_DOWNLOADS } from "../../../../../lib/verse-limits";

export const maxDuration = 300;

const FORMATS = {
  mp3: { type: "audio/mpeg", cache: "private, max-age=3600" },
  wav: { type: "audio/wav", cache: "private, no-store" },
} as const;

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

  const range = request.headers.get("range");
  if (format === "wav" && range && !/^bytes=0-\d*$/.test(range)) {
    return new NextResponse("Range not satisfiable", { status: 416 });
  }
  if (format === "wav" && invite.downloads >= MAX_DOWNLOADS) {
    return new NextResponse("Not found", { status: 404 });
  }
  const response = await fetchVps(`instrumentals/${song.id}.${format}`, range ? { Range: range } : {});
  if (!response.ok && response.status !== 206) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (format === "wav") {
    const { data } = await supabaseAdmin.rpc("verse_take_download", { p_token: token, p_max: MAX_DOWNLOADS });
    if (data !== true) {
      void response.body?.cancel().catch(() => {});
      return new NextResponse("Not found", { status: 404 });
    }
  }

  const headers = passthroughVpsHeaders(response, FORMATS[format].type);
  headers.set("Cache-Control", FORMATS[format].cache);
  if (format === "wav") {
    const fileName = `Peyt Spencer - ${song.title} (Instrumental).wav`.replace(/["\\]/g, "");
    headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
  }

  return new NextResponse(response.body, { status: response.status, headers });
}

export function HEAD() {
  return new NextResponse(null, { status: 405, headers: { Allow: "GET", "Content-Length": "0" } });
}
