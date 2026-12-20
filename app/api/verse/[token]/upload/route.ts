import { NextResponse } from "next/server";
import { s3, s3Bucket } from "../../../shared/s3";
import { objectExists, sanitizeFilename } from "../../../shared/moments";
import {
  abortMultipart,
  completeMultipart,
  createMultipart,
  multipartRateLimit,
  respond,
  resumeMultipart,
} from "../../../shared/multipart";
import {
  MAX_VERSE_BYTES,
  getActiveInvite,
  getVerseSong,
  verseFileName,
  versePrefixFor,
} from "../../../../lib/verse";
import { sendVerseArrived } from "../../../../../lib/sendgrid";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const limited = await multipartRateLimit(request, "verse-multipart");
  if (limited) return limited;

  if (!s3 || !s3Bucket) {
    return NextResponse.json({ error: "Upload storage is not configured." }, { status: 503 });
  }

  const invite = await getActiveInvite(token);
  if (!invite) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const prefix = versePrefixFor(token);
  const ownKey = typeof body.key === "string" && body.key.length > prefix.length && body.key.startsWith(prefix);

  if (body.action === "create") {
    const filename = typeof body.filename === "string" ? body.filename : "";
    const size = Number(body.size);
    if (!filename) return NextResponse.json({ error: "Missing filename" }, { status: 400 });
    if (!Number.isFinite(size) || size <= 0) {
      return NextResponse.json({ error: "Missing size" }, { status: 400 });
    }
    if (size > MAX_VERSE_BYTES) return NextResponse.json({ error: "File too large" }, { status: 413 });

    const created = await createMultipart({
      key: `${prefix}${Date.now()}-${sanitizeFilename(filename)}`,
      size,
      contentType: /^(audio|video)\//.test(body.contentType) ? body.contentType : "application/octet-stream",
    });
    return NextResponse.json({ ...created, exists: false });
  }

  if (body.action === "complete") {
    if (!ownKey) return NextResponse.json({ error: "Invalid key" }, { status: 400 });
    const size = Number(body.size);
    if (!Number.isFinite(size) || size <= 0) {
      return NextResponse.json({ error: "Missing size" }, { status: 400 });
    }
    if (await objectExists(body.key)) return NextResponse.json({ ok: true, key: body.key });
    let result;
    try {
      result = await completeMultipart(body, { maxSize: MAX_VERSE_BYTES });
    } catch (err) {
      if ((err as { name?: string }).name === "NoSuchUpload" && (await objectExists(body.key))) {
        return NextResponse.json({ ok: true, key: body.key });
      }
      throw err;
    }
    if (result.status === 200) {
      await sendVerseArrived({
        name: invite.name,
        songTitle: getVerseSong(invite.song)!.title,
        fileName: verseFileName(body.key, token),
      });
    }
    return respond(result);
  }

  if (body.action === "abort") {
    if (!ownKey) return NextResponse.json({ error: "Invalid key" }, { status: 400 });
    return respond(await abortMultipart(body));
  }

  if (body.action === "resume") {
    if (!ownKey) return NextResponse.json({ error: "Invalid key" }, { status: 400 });
    if (await objectExists(body.key)) return NextResponse.json({ key: body.key, done: true });
    return respond(await resumeMultipart(body));
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
