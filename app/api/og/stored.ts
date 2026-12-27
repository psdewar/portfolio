import { createHash } from "node:crypto";
import { after } from "next/server";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { takeScreenshot } from "../../lib/screenshot";
import { s3, s3Bucket } from "../shared/s3";

export const OG_CACHE_CONTROL = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";

// A hung storage call must not eat the time the screenshot fallback needs.
const storageTimeout = () => ({ abortSignal: AbortSignal.timeout(4000) });

async function readPicture(key: string): Promise<Uint8Array | null> {
  if (!s3 || !s3Bucket) return null;
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: s3Bucket, Key: key }), storageTimeout());
    const bytes = await res.Body?.transformToByteArray();
    return bytes?.length ? new Uint8Array(bytes) : null;
  } catch (error) {
    if ((error as Error).name !== "NoSuchKey") console.error("OG picture read failed:", error);
    return null;
  }
}

async function storePicture(key: string, picture: Uint8Array) {
  if (!s3 || !s3Bucket) return;
  try {
    await s3.send(
      new PutObjectCommand({ Bucket: s3Bucket, Key: key, Body: picture, ContentType: "image/jpeg" }),
      storageTimeout(),
    );
  } catch (error) {
    console.error("OG picture store failed:", error);
  }
}

// Draws a picture once. `inputs` is everything that shapes it, so changed content
// is a new object and nothing needs purging. With `latest`, a change sends the
// previous picture at once and draws the new one after the response.
export async function storedPicture(
  inputs: unknown,
  draw: () => Promise<ArrayBuffer>,
  latest?: string,
): Promise<Uint8Array> {
  const hash = createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
  const key = `og/${latest ? `${latest}-` : ""}${hash}.jpg`;
  const latestKey = latest && `og/${latest}-latest.jpg`;

  const stored = await readPicture(key);
  if (stored) return stored;

  const redraw = async () => {
    const picture = new Uint8Array(await draw());
    await Promise.all([key, latestKey].flatMap((k) => (k ? [storePicture(k, picture)] : [])));
    return picture;
  };

  const previous = latestKey ? await readPicture(latestKey) : null;
  if (!previous) return redraw();
  after(() => redraw().catch((error) => console.error("OG picture redraw failed:", error)));
  return previous;
}

export function storedScreenshot(options: {
  htmlContent: string;
  viewport: { width: number; height: number };
  quality: number;
  waitForTimeout: number;
}) {
  return storedPicture([options.htmlContent, options.viewport, options.quality], () =>
    takeScreenshot({ path: "about:blank", deviceScaleFactor: 2, ...options }),
  );
}
