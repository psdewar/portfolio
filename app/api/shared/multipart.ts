import { NextResponse } from "next/server";
import {
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  ListPartsCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isAdminAuthorized } from "./admin-auth";
import { s3, s3Bucket } from "./s3";
import { checkRateLimit, getClientIP } from "./rate-limit";

const MIN_PART = 5 * 1024 * 1024;
const DEFAULT_PART = 8 * 1024 * 1024;
const MAX_PARTS = 10000;
const PART_URL_TTL = 12 * 60 * 60;

export type CoreResult = { status: number; json: Record<string, unknown> };

export const respond = (r: CoreResult) => NextResponse.json(r.json, { status: r.status });

function partSizeFor(size: number) {
  let part = DEFAULT_PART;
  if (Math.ceil(size / part) > MAX_PARTS) part = Math.ceil(size / MAX_PARTS);
  return Math.max(part, MIN_PART);
}

function presignParts(key: string, uploadId: string, partCount: number) {
  return Promise.all(
    Array.from({ length: partCount }, (_, i) =>
      getSignedUrl(
        s3!,
        new UploadPartCommand({
          Bucket: s3Bucket!,
          Key: key,
          UploadId: uploadId,
          PartNumber: i + 1,
        }),
        { expiresIn: PART_URL_TTL },
      ),
    ),
  );
}

export async function multipartRateLimit(request: Request, category: string) {
  const rate = (await isAdminAuthorized(request))
    ? { allowed: true, resetIn: 0 }
    : checkRateLimit(getClientIP(request), category, {
        windowMs: 60 * 60 * 1000,
        maxRequests: 500,
      });
  if (rate.allowed) return null;
  return NextResponse.json(
    { error: "Too many requests. Try again later." },
    { status: 429, headers: { "Retry-After": String(Math.ceil(rate.resetIn / 1000)) } },
  );
}

export async function createMultipart(params: {
  key: string;
  size: number;
  contentType: string;
  metadata?: Record<string, string>;
}) {
  const { key, size, contentType, metadata } = params;
  const created = await s3!.send(
    new CreateMultipartUploadCommand({
      Bucket: s3Bucket,
      Key: key,
      ContentType: contentType,
      Metadata: metadata,
    }),
  );
  const uploadId = created.UploadId!;
  const partSize = partSizeFor(size);
  const partCount = Math.ceil(size / partSize);
  const partUrls = await presignParts(key, uploadId, partCount);
  return { key, uploadId, partSize, partUrls };
}

export async function completeMultipart(
  body: Record<string, unknown>,
  opts: { maxSize?: number } = {},
): Promise<CoreResult> {
  const { key, uploadId, parts } = body as {
    key?: string;
    uploadId?: string;
    parts?: Array<{ partNumber: number; etag: string }>;
  };
  if (!key || !uploadId || !Array.isArray(parts) || parts.length === 0) {
    return { status: 400, json: { error: "Missing complete params" } };
  }
  await s3!.send(
    new CompleteMultipartUploadCommand({
      Bucket: s3Bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts
          .slice()
          .sort((a, b) => a.partNumber - b.partNumber)
          .map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
      },
    }),
  );

  const expectedSize = Number(body.size);
  if ((Number.isFinite(expectedSize) && expectedSize > 0) || opts.maxSize) {
    const head = await s3!.send(new HeadObjectCommand({ Bucket: s3Bucket, Key: key }));
    if (head.ContentLength !== expectedSize) {
      await s3!.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: key }));
      return {
        status: 500,
        json: { error: "Upload verification failed: size mismatch. Try again." },
      };
    }
    if (opts.maxSize && head.ContentLength! > opts.maxSize) {
      await s3!.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: key }));
      return { status: 413, json: { error: "File too large" } };
    }
  }
  return { status: 200, json: { ok: true, key } };
}

export async function abortMultipart(body: Record<string, unknown>): Promise<CoreResult> {
  const { key, uploadId } = body as { key?: string; uploadId?: string };
  if (!key || !uploadId) {
    return { status: 400, json: { error: "Missing abort params" } };
  }
  await s3!.send(
    new AbortMultipartUploadCommand({ Bucket: s3Bucket, Key: key, UploadId: uploadId }),
  );
  return { status: 200, json: { ok: true } };
}

export async function resumeMultipart(body: Record<string, unknown>): Promise<CoreResult> {
  const key = typeof body.key === "string" ? body.key : "";
  const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
  const size = Number(body.size);
  if (!key || !uploadId || !Number.isFinite(size) || size <= 0) {
    return { status: 400, json: { error: "Missing resume params" } };
  }
  const partSize = partSizeFor(size);
  const partCount = Math.ceil(size / partSize);

  const uploadedParts: Array<{ partNumber: number; etag: string }> = [];
  try {
    let marker: string | undefined;
    do {
      const listed = await s3!.send(
        new ListPartsCommand({
          Bucket: s3Bucket,
          Key: key,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }),
      );
      for (const p of listed.Parts || []) {
        if (p.PartNumber != null && p.ETag) {
          uploadedParts.push({ partNumber: p.PartNumber, etag: p.ETag });
        }
      }
      marker = listed.IsTruncated ? listed.NextPartNumberMarker : undefined;
    } while (marker);
  } catch {
    return { status: 410, json: { error: "Upload session expired", expired: true } };
  }

  const partUrls = await presignParts(key, uploadId, partCount);
  return { status: 200, json: { key, uploadId, partSize, partUrls, uploadedParts } };
}
