import { NextResponse } from "next/server";
import { checkinMetadata } from "../../shared/checkin-metadata";
import { s3, s3Bucket } from "../../shared/s3";
import { isUploadAuthorized, checkinIdFromPasscode } from "../../shared/moments-auth";
import {
  sanitizeFilename,
  contentKey,
  objectExists,
  recordCityFromCoords,
  coordsFrom,
} from "../../shared/moments";
import {
  abortMultipart,
  completeMultipart,
  createMultipart,
  multipartRateLimit,
  respond,
  resumeMultipart,
} from "../../shared/multipart";

export async function POST(request: Request) {
  const limited = await multipartRateLimit(request, "moments-multipart");
  if (limited) return limited;

  if (!s3 || !s3Bucket) {
    return NextResponse.json({ error: "Upload storage is not configured." }, { status: 503 });
  }
  if (!process.env.MOMENTS_PASSCODE) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  if (!(await isUploadAuthorized(request, body.passcode))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (body.action === "create") {
    const filename = typeof body.filename === "string" ? body.filename : "";
    const size = Number(body.size);
    if (!filename) {
      return NextResponse.json({ error: "Missing filename" }, { status: 400 });
    }
    if (!Number.isFinite(size) || size <= 0) {
      return NextResponse.json({ error: "Missing size" }, { status: 400 });
    }

    const hash =
      typeof body.hash === "string" && /^[a-f0-9]{64}$/.test(body.hash)
        ? body.hash
        : "";
    const captured =
      typeof body.captured === "number" &&
      Number.isFinite(body.captured) &&
      body.captured > 0
        ? Math.floor(body.captured)
        : undefined;
    const key = hash
      ? contentKey(filename, hash, captured)
      : `drops/${Date.now()}-${sanitizeFilename(filename)}`;
    if (hash && (await objectExists(key))) {
      return NextResponse.json({ key, exists: true });
    }

    const coords = coordsFrom(body as Record<string, unknown>);
    if (hash && coords) await recordCityFromCoords(key, coords.lat, coords.lng);

    const created = await createMultipart({
      key,
      size,
      contentType:
        typeof body.contentType === "string" && body.contentType
          ? body.contentType
          : "application/octet-stream",
      metadata: checkinMetadata(checkinIdFromPasscode(body.passcode)),
    });

    return NextResponse.json({ ...created, exists: false });
  }

  if (body.action === "complete") return respond(await completeMultipart(body));

  if (body.action === "abort") return respond(await abortMultipart(body));

  if (body.action === "resume") return respond(await resumeMultipart(body));

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
