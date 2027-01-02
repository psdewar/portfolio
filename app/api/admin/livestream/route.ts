import { after } from "next/server";
import { adminJson } from "../../shared/admin-route";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { TWITCH_LABELS, cleanYouTubeTags } from "../../../lib/live-network";
import { getNextStream } from "../../../lib/live";
import { isPlaylistId } from "../../../lib/youtube";
import {
  cancelScheduledBroadcast,
  getAdminState,
  syncBroadcast,
  syncFacebookVideos,
  syncTwitchDetails,
  logRelayError,
  recheckTwitch,
  THUMBNAIL_MAX_BYTES,
  THUMBNAIL_PATH,
} from "../../../lib/livestream";

const PRIVACY = ["public", "unlisted", "private"];
const THUMBNAIL_TYPES = ["image/jpeg", "image/png"];
const MAX_LENGTH = { title: 100, description: 5000, greeting: 200 };

function parseThumbnail(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png));base64,(.+)$/);
  if (!match || !THUMBNAIL_TYPES.includes(match[1])) throw new Error("Thumbnail must be a JPG or PNG");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > THUMBNAIL_MAX_BYTES) throw new Error("Thumbnail must be under 2 MB");
  return { type: match[1], bytes };
}

/** Only the fields sent are saved. */
function parseText(body: Record<string, unknown>) {
  const update: Record<string, string | string[]> = {};
  for (const [field, max] of Object.entries(MAX_LENGTH)) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > max) {
      throw new Error(`The ${field} must be ${max} characters or fewer`);
    }
    update[field] = value;
  }
  const { tags } = body;
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string")) throw new Error("Invalid tags");
    update.tags = cleanYouTubeTags(tags);
  }
  return update;
}

function parseExtras(body: Record<string, unknown>) {
  const update: { youtube_playlist_id?: string; paid_promotion?: boolean; twitch_labels?: string[] } = {};
  const { playlist, paidPromotion, twitchLabels } = body;
  if (playlist !== undefined) {
    if (typeof playlist !== "string" || (playlist && !isPlaylistId(playlist))) throw new Error("Invalid playlist");
    update.youtube_playlist_id = playlist;
  }
  if (paidPromotion !== undefined) {
    if (typeof paidPromotion !== "boolean") throw new Error("Invalid paid promotion");
    update.paid_promotion = paidPromotion;
  }
  if (twitchLabels !== undefined) {
    const known: readonly string[] = TWITCH_LABELS.map((item) => item.id);
    if (!Array.isArray(twitchLabels) || !twitchLabels.every((id) => known.includes(id))) {
      throw new Error("Invalid content labels");
    }
    update.twitch_labels = twitchLabels;
  }
  return update;
}

export function GET(request: Request) {
  return adminJson(request, async () => {
    const state = await getAdminState();
    if (state.network.public.some((c) => c.channel === "twitch" && c.confirm === "late")) {
      after(() => recheckTwitch().catch((e) => logRelayError("twitch on air", e)));
    }
    return state;
  });
}

export function POST(request: Request) {
  return adminJson(request, async () => {
    const body = await request.json();
    if (body.privacy !== undefined && !PRIVACY.includes(body.privacy)) throw new Error("Invalid privacy");
    const text = parseText(body);
    const extras = parseExtras(body);
    const thumbnail = body.thumbnail ? parseThumbnail(body.thumbnail) : null;

    if (thumbnail) {
      const { error } = await supabaseAdmin.storage
        .from("livestream")
        .upload(THUMBNAIL_PATH, thumbnail.bytes, { contentType: thumbnail.type, upsert: true });
      if (error) throw error;
    }

    // Read first: a box just cleared has to be cleared on the platform too.
    const before = await supabaseAdmin
      .from("livestream_settings")
      .select("paid_promotion, twitch_labels")
      .eq("id", 1)
      .single();
    if (before.error) throw before.error;
    const paidChanged =
      extras.paid_promotion !== undefined && extras.paid_promotion !== before.data.paid_promotion;
    const labelsChanged =
      extras.twitch_labels !== undefined &&
      String([...extras.twitch_labels].sort()) !== String([...before.data.twitch_labels].sort());
    const warnings: string[] = [];

    const { error } = await supabaseAdmin
      .from("livestream_settings")
      .update({
        ...text,
        ...extras,
        ...(body.privacy !== undefined ? { privacy: body.privacy } : {}),
        ...(body.notify !== undefined ? { notify_subscribers: !!body.notify } : {}),
        ...(thumbnail ? { thumbnail_path: THUMBNAIL_PATH, thumbnail_type: thumbnail.type } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    if (error) throw error;

    await syncFacebookVideos().catch((e) => logRelayError("update facebook videos", e));
    await syncTwitchDetails({ brandedChanged: paidChanged, labelsChanged, warnings }).catch((e) =>
      logRelayError("update twitch", e),
    );

    const connected = await supabaseAdmin
      .from("youtube_accounts")
      .select("account")
      .eq("account", "main")
      .maybeSingle();
    if (connected.error) throw connected.error;
    if (!connected.data) return { youtube: false, warnings };

    // An empty date was cleared. Without one, the saved date still needs its broadcast.
    if (body.nextStream === "") await cancelScheduledBroadcast(warnings);
    const savedStart = body.nextStream === undefined ? await getNextStream() : null;
    await syncBroadcast("main", {
      update: true,
      scheduledStart: body.nextStream,
      thumbnail: !!thumbnail,
      savedStart,
      create: !!(body.nextStream || savedStart),
      paidChanged,
      warnings,
    });
    // youtube means connected: the page reads false as "connect YouTube".
    return { youtube: true, warnings };
  });
}
