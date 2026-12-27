import {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { revalidateTag, unstable_cache } from "next/cache";
import sharp from "sharp";
import { s3, s3Bucket } from "./s3";
import { getShows, isShowOnTrip, publicVenueName } from "../../lib/shows";
import { momentDate } from "../../lib/moment-date";

const FEATURED_KEY = "featured.json";

// next@16.1.1 (installed) declares revalidateTag(tag, profile) with profile
// REQUIRED — see node_modules/next/dist/server/web/spec-extension/revalidate.d.ts.
// The one-arg form from Next 14/15 fails tsc here ("Expected 2 arguments, but
// got 1"). "max" is the hard-purge profile.
export function purgeFeatured() {
  revalidateTag("moments-featured", "max");
}

async function getJson(key: string): Promise<unknown> {
  if (!s3 || !s3Bucket) return null;
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: s3Bucket, Key: key }));
    const text = await res.Body?.transformToString();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function putJson(key: string, value: unknown): Promise<void> {
  if (!s3 || !s3Bucket) return;
  await s3.send(
    new PutObjectCommand({
      Bucket: s3Bucket,
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json",
    }),
  );
}

export function sanitizeFilename(name: string) {
  return name.replace(/[^\w.-]/g, "_").slice(0, 200);
}

export function contentKey(filename: string, hash: string, captured?: number) {
  const dot = filename.lastIndexOf(".");
  const ext =
    dot > 0 ? filename.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const body = captured ? `${hash}-${captured}` : hash;
  return ext ? `drops/${body}.${ext}` : `drops/${body}`;
}

export function previewKeyFor(originalKey: string): string {
  const base = originalKey.replace(/^drops\//, "").replace(/\.[^./]+$/, "");
  return `previews/${base}.jpg`;
}

export const ORIGINS_PREFIX = "origins/";

const baseOfKey = (key: string) =>
  key.replace(/^(drops|previews|origins)\//, "").replace(/\.[^./]+$/, "");

const originHintKey = (originalKey: string) =>
  `${ORIGINS_PREFIX}${originalKey.replace(/^drops\//, "")}`;

export async function recordOriginalHint(originalKey: string): Promise<void> {
  if (!s3 || !s3Bucket) return;
  await s3.send(
    new PutObjectCommand({
      Bucket: s3Bucket,
      Key: originHintKey(originalKey),
      Body: "",
    }),
  );
}

export type MomentSource = {
  key: string;
  originalKey?: string;
  previewKey?: string;
  viewKey: string;
  size: number;
  lastModified: Date | null;
};

export async function listAll(prefix: string) {
  const out: Array<{ key: string; size: number; lastModified: Date | null }> = [];
  if (!s3 || !s3Bucket) return out;
  let token: string | undefined;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket: s3Bucket, Prefix: prefix, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) {
      if (o.Key && o.Key !== prefix) {
        out.push({ key: o.Key, size: o.Size ?? 0, lastModified: o.LastModified ?? null });
      }
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

export async function listMomentSources(): Promise<MomentSource[]> {
  const [drops, previews, hints] = await Promise.all([
    listAll("drops/"),
    listAll("previews/"),
    listAll(ORIGINS_PREFIX),
  ]);
  const previewByBase = new Map(previews.map((p) => [baseOfKey(p.key), p]));
  const bases = new Set(drops.map((d) => baseOfKey(d.key)));
  const out: MomentSource[] = drops.map((d) => {
    const preview = previewByBase.get(baseOfKey(d.key));
    return {
      key: d.key,
      originalKey: d.key,
      previewKey: preview?.key,
      viewKey: d.key,
      size: d.size,
      lastModified: d.lastModified,
    };
  });
  const hintByBase = new Map<string, string>();
  for (const h of hints) {
    hintByBase.set(baseOfKey(h.key), `drops/${h.key.slice(ORIGINS_PREFIX.length)}`);
  }
  for (const p of previews) {
    const base = baseOfKey(p.key);
    const key = hintByBase.get(base);
    if (bases.has(base) || !key || OG_VIDEO_EXT.test(key)) continue;
    out.push({
      key,
      previewKey: p.key,
      viewKey: p.key,
      size: p.size,
      lastModified: p.lastModified,
    });
  }
  return out;
}

export function sourceKeysFor(originalKey: string): string[] {
  return OG_VIDEO_EXT.test(originalKey)
    ? [previewKeyFor(originalKey)]
    : [previewKeyFor(originalKey), originalKey];
}

const CITIES_KEY = "cities.json";

export async function getCities(): Promise<Record<string, string>> {
  const parsed = await getJson(CITIES_KEY);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
}

export async function setCity(key: string, city: string | null): Promise<void> {
  const current = await getCities();
  if (city) current[key] = city;
  else delete current[key];
  await putJson(CITIES_KEY, current);
}

const SHOW_OVERRIDES_KEY = "show-overrides.json";
export const OFF_CONCERT = "none";
const PLACES_KEY = "places.json";

export async function getPlaces(): Promise<Record<string, string>> {
  const parsed = await getJson(PLACES_KEY);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
}

export async function setPlace(key: string, place: string | null | undefined): Promise<void> {
  const value = place?.trim().slice(0, 60);
  const current = await getPlaces();
  if (value) current[key] = value;
  else if (key in current) delete current[key];
  else return;
  await putJson(PLACES_KEY, current);
}

export async function getShowOverrides(): Promise<Record<string, string>> {
  const parsed = await getJson(SHOW_OVERRIDES_KEY);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
}

export async function setShowOverride(key: string, date: string | null): Promise<void> {
  const current = await getShowOverrides();
  if (date) current[key] = date;
  else if (key in current) delete current[key];
  else return;
  await putJson(SHOW_OVERRIDES_KEY, current);
}

export async function listConcerts(): Promise<
  Array<{ date: string; label: string; venue: string | null }>
> {
  const today = new Date().toISOString().slice(0, 10);
  return (await getShows())
    .filter((s) => s.city && isShowOnTrip(s) && s.date.slice(0, 10) <= today)
    .map((s) => {
      const name = publicVenueName(s);
      return {
        date: s.date.slice(0, 10),
        label: showLabel(s),
        venue: name && (s.venueLabel || !/^\d/.test(name)) ? name : null,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function capturedAt(key: string): number | null {
  const m = key.match(/^drops\/[a-f0-9]{64}-(\d+)\./);
  return m ? Number(m[1]) : null;
}

export function captureMs(key: string, taken: Record<string, VideoProbe> = {}): number | null {
  return capturedAt(key) ?? (taken[key]?.t || null);
}

export function coordsFrom(body: Record<string, unknown>) {
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
    ? { lat, lng }
    : null;
}

const STOPS_KEY = "stops.json";
const STOP_RADIUS_KM = 100;
const GEOCODE_UA = "peytspencer.com moments (psdewar2@gmail.com)";

export function showLabel(s: { city: string; region: string }) {
  return s.region ? `${s.city}, ${s.region}` : s.city;
}

async function geocodeStop(label: string): Promise<[number, number] | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(label)}&format=jsonv2&limit=1`,
      { headers: { "User-Agent": GEOCODE_UA } },
    );
    const hit = ((await res.json()) as Array<{ lat: string; lon: string }>)[0];
    const lat = Number(hit?.lat);
    const lng = Number(hit?.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
  } catch {
    return null;
  }
}

async function stopCoords(): Promise<Array<{ label: string; lat: number; lng: number }>> {
  const [shows, cachedRaw] = await Promise.all([getShows(), getJson(STOPS_KEY)]);
  const cached =
    cachedRaw && typeof cachedRaw === "object"
      ? (cachedRaw as Record<string, [number, number]>)
      : {};
  const labels = new Set<string>();
  for (const s of shows) if (s.city) labels.add(showLabel(s));
  const out: Array<{ label: string; lat: number; lng: number }> = [];
  let added = false;
  for (const label of labels) {
    let c = cached[label];
    if (!c) {
      const g = await geocodeStop(label);
      if (!g) continue;
      cached[label] = g;
      c = g;
      added = true;
    }
    out.push({ label, lat: c[0], lng: c[1] });
  }
  if (added) await putJson(STOPS_KEY, cached).catch(() => {});
  return out;
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// GPS never invents a label: coordinates snap to the nearest tour stop, so
// every city shown is one the tour actually visited.
export async function cityFromCoords(lat: number, lng: number): Promise<string | null> {
  try {
    const stops = await stopCoords();
    let best: string | null = null;
    let bestD = Infinity;
    for (const s of stops) {
      const d = distanceKm(lat, lng, s.lat, s.lng);
      if (d < bestD) {
        bestD = d;
        best = s.label;
      }
    }
    return bestD <= STOP_RADIUS_KM ? best : null;
  } catch {
    return null;
  }
}

// The photo's own GPS decides its stop; skip if a city is already stored. The
// re-read after writing recovers a write lost to a concurrent sibling upload.
export async function recordCityFromCoords(
  key: string,
  lat: number,
  lng: number,
): Promise<void> {
  try {
    const cities = await getCities();
    if (cities[key]) return;
    const city = await cityFromCoords(lat, lng);
    if (!city) return;
    await setCity(key, city);
    const check = await getCities();
    if (!check[key]) await setCity(key, city);
  } catch {}
}

// City per moment, read from cities.json. Keys not yet stored are backfilled
// once: the show whose date matches the capture timestamp embedded in the key
// (same day or the small hours after) is written back, so the city is derived
// a single time and saved rather than recomputed per request.
export async function resolveCities(
  keys: string[],
  taken: Record<string, VideoProbe> = {},
): Promise<Record<string, string>> {
  const out = await getCities();
  const need = keys.filter((k) => !out[k] && captureMs(k, taken) != null);
  if (need.length === 0) return out;
  let derived = 0;
  try {
    const shows = await getShows();
    const days = new Map<string, string>();
    for (const off of [0, 1]) {
      for (const s of shows) {
        const t = new Date(s.date).getTime();
        if (!Number.isFinite(t) || !s.city) continue;
        const day = new Date(t + off * 86400000).toISOString().slice(0, 10);
        if (!days.has(day)) days.set(day, showLabel(s));
      }
    }
    for (const k of need) {
      const city = days.get(new Date(captureMs(k, taken)!).toISOString().slice(0, 10));
      if (city) {
        out[k] = city;
        derived++;
      }
    }
  } catch {}
  if (derived > 0) await putJson(CITIES_KEY, out).catch(() => {});
  return out;
}

// A stop is the run of shows a moment belongs to: shows in its city are
// clustered when fewer than 8 days apart, and the moment joins the cluster
// whose date span it falls within, padded by 14 days on each side. `visit` is
// the cluster's first show date (YYYY-MM-DD); `leg` is the leg of the
// earliest show in the cluster that has one. A key with no capture time joins
// its city's only cluster. Same city, different trip, different stop.
type Stop = { visit: string; show?: string; leg?: string; offConcert?: boolean };

type StopCluster = {
  start: number;
  end: number;
  dates: Array<{ t: number; date: string }>;
  leg?: string;
};

export async function resolveStops(
  keys: string[],
  cities: Record<string, string>,
  taken: Record<string, VideoProbe> = {},
  overrides: Record<string, string> = {},
): Promise<Record<string, Stop>> {
  const out: Record<string, Stop> = {};
  try {
    const shows = await getShows();
    const byLabel = new Map<string, Array<{ t: number; date: string; leg?: string | null }>>();
    for (const s of shows) {
      if (!s.city || !isShowOnTrip(s)) continue;
      const t = new Date(s.date).getTime();
      if (!Number.isFinite(t)) continue;
      const label = showLabel(s);
      const list = byLabel.get(label) ?? [];
      list.push({ t, date: s.date.slice(0, 10), leg: s.leg });
      byLabel.set(label, list);
    }
    const clusters = new Map<string, StopCluster[]>();
    for (const [label, entries] of byLabel) {
      entries.sort((a, b) => a.t - b.t);
      const list: StopCluster[] = [];
      for (const e of entries) {
        const last = list[list.length - 1];
        if (last && e.t - last.end <= 7 * 86400000) {
          last.end = e.t;
          last.dates.push({ t: e.t, date: e.date });
          if (!last.leg && e.leg) last.leg = e.leg;
        } else {
          list.push({
            start: e.t,
            end: e.t,
            dates: [{ t: e.t, date: e.date }],
            leg: e.leg ?? undefined,
          });
        }
      }
      clusters.set(label, list);
    }
    for (const key of keys) {
      const city = cities[key];
      const t = captureMs(key, taken);
      if (!city) continue;
      const list = clusters.get(city);
      if (!list || list.length === 0) continue;
      const pinned = overrides[key];
      const cluster = pinned ? list.find((c) => c.dates.some((d) => d.date === pinned)) : null;
      if (pinned && cluster) {
        out[key] = {
          visit: new Date(cluster.start).toISOString().slice(0, 10),
          show: pinned,
          ...(cluster.leg ? { leg: cluster.leg } : {}),
        };
        continue;
      }
      if (t == null) {
        if (list.length === 1) {
          const c = list[0];
          const visit = new Date(c.start).toISOString().slice(0, 10);
          out[key] = { visit, show: visit, ...(c.leg ? { leg: c.leg } : {}) };
        }
        continue;
      }
      let best: StopCluster | null = null;
      let bestD = Infinity;
      for (const c of list) {
        const d =
          t >= c.start && t <= c.end
            ? 0
            : Math.min(Math.abs(t - c.start), Math.abs(t - c.end));
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best && bestD <= 14 * 86400000) {
        const nearest = (date: string) => Math.abs(Date.parse(`${date}T23:00:00Z`) - t);
        const show = best.dates.reduce((a, b) => (nearest(b.date) < nearest(a.date) ? b : a)).date;
        out[key] = {
          visit: new Date(best.start).toISOString().slice(0, 10),
          show,
          ...(best.leg ? { leg: best.leg } : {}),
        };
      }
    }
    for (const key of keys) {
      if (overrides[key] !== OFF_CONCERT || !out[key]) continue;
      delete out[key].show;
      out[key].offConcert = true;
    }
  } catch {}
  return out;
}

async function visitOfShow(label: string, date: string): Promise<string | null> {
  const shows = await getShows();
  const days = shows
    .filter((s) => s.city && isShowOnTrip(s) && showLabel(s) === label)
    .map((s) => new Date(s.date).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const t = new Date(date).getTime();
  let start: number | null = null;
  let prev = 0;
  for (const d of days) {
    if (start === null || d - prev > 7 * 86400000) start = d;
    prev = d;
    if (d === t) return new Date(start).toISOString().slice(0, 10);
  }
  return null;
}

// Puts the given leg's moments first, in show order (oldest visit first), then
// the older tours, then wrapping to newer ones. Falls back to rotating to the
// newest stop when the leg has no moments yet.
export function rotateToLeg(
  keys: string[],
  stops: Record<string, { visit: string; leg?: string }>,
  cities: Record<string, string>,
  leg: string,
): string[] {
  let target = leg;
  const inLeg = (k: string) => stops[k]?.leg === target;
  let i = keys.findIndex(inLeg);
  if (i < 0) {
    let bestVisit = "";
    for (let j = 0; j < keys.length; j++) {
      const visit = stops[keys[j]]?.visit;
      if (visit && visit > bestVisit) {
        bestVisit = visit;
        i = j;
      }
    }
    if (i < 0) return keys;
    const newestLeg = stops[keys[i]].leg;
    if (newestLeg) {
      target = newestLeg;
      i = keys.findIndex(inLeg);
    }
  }
  if (inLeg(keys[i])) {
    const legKeys = keys
      .filter(inLeg)
      .sort((a, b) => stops[a].visit.localeCompare(stops[b].visit));
    const rest = [...keys.slice(i), ...keys.slice(0, i)].filter((k) => !inLeg(k));
    return [...legKeys, ...rest];
  }
  const groupOf = (k: string) => `${cities[k] ?? ""}|${stops[k]?.visit ?? ""}`;
  while (i > 0 && groupOf(keys[i - 1]) === groupOf(keys[i])) i--;
  return [...keys.slice(i), ...keys.slice(0, i)];
}

export async function objectExists(key: string): Promise<boolean> {
  if (!s3 || !s3Bucket) return false;
  try {
    await s3.send(new HeadObjectCommand({ Bucket: s3Bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function createUploadUrl(
  filename: string,
  contentType?: string,
  key?: string,
  metadata?: Record<string, string>,
) {
  const objectKey = key || `drops/${Date.now()}-${sanitizeFilename(filename)}`;
  const url = await getSignedUrl(
    s3!,
    new PutObjectCommand({
      Bucket: s3Bucket!,
      Key: objectKey,
      ContentType: contentType || "application/octet-stream",
      Metadata: metadata,
    }),
    { expiresIn: 900 },
  );
  return { url, key: objectKey };
}

export async function getFeatured(): Promise<string[]> {
  const parsed = await getJson(FEATURED_KEY);
  return Array.isArray(parsed)
    ? parsed.filter((k): k is string => typeof k === "string")
    : [];
}

export async function setFeatured(keys: string[]): Promise<void> {
  await putJson(FEATURED_KEY, keys);
}

const OG_KEY = "og.json";

// The single moment chosen as the link-preview (OG) image, separate from the
// slideshow order. Empty/unset means surfaces fall back to their own default.
export async function getOgKey(): Promise<string | null> {
  const parsed = await getJson(OG_KEY);
  return typeof parsed === "string" && parsed.startsWith("drops/") ? parsed : null;
}

export async function setOgKey(key: string | null): Promise<void> {
  await putJson(OG_KEY, key);
}

const OG_FALLBACK = "https://peytspencer.com/og/home.jpeg";
const OG_VIDEO_EXT = /\.(mp4|mov|m4v|webm|ogg)$/i;

// Renders the chosen OG moment (or the first slideshow photo) as one resized
// JPEG Response. Backs /api/og/moments, which the fund page shows in place of
// the gallery during OG capture.
export async function getOgMomentKey(): Promise<string | undefined> {
  const [ogKey, featured] = await Promise.all([getOgKey(), getFeatured()]);
  return ogKey && !OG_VIDEO_EXT.test(ogKey) ? ogKey : featured.find((k) => !OG_VIDEO_EXT.test(k));
}

export async function renderOgMoment(): Promise<Response> {
  if (!s3 || !s3Bucket) return Response.redirect(OG_FALLBACK);

  const key = await getOgMomentKey();
  if (!key) return Response.redirect(OG_FALLBACK);

  for (const source of sourceKeysFor(key)) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: s3Bucket, Key: source }));
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) continue;

      const jpeg = await sharp(Buffer.from(bytes))
        .rotate()
        .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();

      return new Response(new Uint8Array(jpeg), {
        headers: {
          "Content-Type": "image/jpeg",
          // Read by the trip capture, which stores what it sees: never a stale copy.
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      console.error("renderOgMoment failed for", source, error);
    }
  }
  return Response.redirect(OG_FALLBACK);
}

const DIMS_KEY = "dims.json";

export async function getDims(): Promise<Record<string, [number, number]>> {
  const parsed = await getJson(DIMS_KEY);
  return parsed && typeof parsed === "object"
    ? (parsed as Record<string, [number, number]>)
    : {};
}

export async function recordDims(entries: Record<string, [number, number]>): Promise<boolean> {
  if (!s3 || !s3Bucket) return false;
  const current = await getDims();
  let changed = false;
  for (const [key, dim] of Object.entries(entries)) {
    if (
      key.startsWith("drops/") &&
      !current[key] &&
      Array.isArray(dim) &&
      dim.length === 2 &&
      Number.isFinite(dim[0]) &&
      Number.isFinite(dim[1]) &&
      dim[0] > 0 &&
      dim[1] > 0
    ) {
      current[key] = [Math.round(dim[0]), Math.round(dim[1])];
      changed = true;
    }
  }
  if (!changed) return false;
  await putJson(DIMS_KEY, current);
  return true;
}

const TAKEN_KEY = "taken.json";
const QT_EXT = /\.(mp4|mov|m4v)$/i;
const MP4_EPOCH_S = 2082844800;
const APPLE_CREATED = "com.apple.quicktime.creationdate";
const APPLE_DATE = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:?\d\d/;

export type VideoProbe = { t: number; d?: number };

export async function getVideoTaken(): Promise<Record<string, VideoProbe>> {
  const parsed = await getJson(TAKEN_KEY);
  if (!parsed || typeof parsed !== "object") return {};
  const out: Record<string, VideoProbe> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === "number") out[k] = { t: v };
    else if (v && typeof v === "object") out[k] = v as VideoProbe;
  }
  return out;
}

async function readRange(key: string, start: number, end: number): Promise<Buffer> {
  const res = await s3!.send(
    new GetObjectCommand({ Bucket: s3Bucket!, Key: key, Range: `bytes=${start}-${end}` }),
  );
  return Buffer.from(await res.Body!.transformToByteArray());
}

async function probeVideoTaken(key: string, size: number): Promise<VideoProbe> {
  for (let off = 0, hops = 0; off < size && hops < 12; hops++) {
    const head = await readRange(key, off, off + 15);
    const short = head.readUInt32BE(0);
    const len = short === 1 ? Number(head.readBigUInt64BE(8)) : short === 0 ? size - off : short;
    if (len < 8) return { t: 0, d: 0 };
    if (head.toString("latin1", 4, 8) === "moov") {
      const moov = await readRange(key, off, off + Math.min(len, 4 << 20) - 1);
      const text = moov.toString("latin1");
      const apple = text.includes(APPLE_CREATED) ? text.match(APPLE_DATE) : null;
      const appleMs = apple ? Date.parse(apple[0]) || 0 : 0;
      const at = moov.indexOf("mvhd");
      if (at < 0) return { t: appleMs, d: 0 };
      const v1 = moov[at + 4] === 1;
      const secs = v1 ? Number(moov.readBigUInt64BE(at + 8)) : moov.readUInt32BE(at + 8);
      const scale = moov.readUInt32BE(at + (v1 ? 24 : 16));
      const units = v1 ? Number(moov.readBigUInt64BE(at + 28)) : moov.readUInt32BE(at + 20);
      return {
        t: appleMs || (secs > MP4_EPOCH_S ? (secs - MP4_EPOCH_S) * 1000 : 0),
        d: scale ? Math.floor(units / scale) : 0,
      };
    }
    off += len;
  }
  return { t: 0, d: 0 };
}

export async function backfillVideoTaken(
  sources: MomentSource[],
  known: Record<string, VideoProbe>,
  cap: number,
): Promise<void> {
  const todo = sources
    .filter((s) => s.originalKey && QT_EXT.test(s.key) && known[s.key]?.d === undefined)
    .slice(0, cap);
  if (!todo.length) return;
  const found: Record<string, VideoProbe> = {};
  await Promise.all(
    todo.map(async (s) => {
      try {
        found[s.key] = await probeVideoTaken(s.originalKey!, s.size);
      } catch {}
    }),
  );
  await putJson(TAKEN_KEY, { ...(await getVideoTaken()), ...found });
}

const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32be = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function parseImageDims(b: Uint8Array): [number, number] | null {
  // PNG
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return [u32be(b, 16), u32be(b, 20)];
  }
  // GIF
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return [u16le(b, 6), u16le(b, 8)];
  }
  // WebP
  if (
    b.length >= 30 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    const fmt = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (fmt === "VP8 ") return [u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff];
    if (fmt === "VP8L") {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
    }
    if (fmt === "VP8X") {
      return [
        1 + (b[24] | (b[25] << 8) | (b[26] << 16)),
        1 + (b[27] | (b[28] << 8) | (b[29] << 16)),
      ];
    }
  }
  // JPEG
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) {
        o++;
        continue;
      }
      const marker = b[o + 1];
      if (marker === 0xff) {
        o++;
        continue;
      }
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        o += 2;
        continue;
      }
      if (
        marker >= 0xc0 && marker <= 0xcf &&
        marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      ) {
        return [u16be(b, o + 7), u16be(b, o + 5)];
      }
      const len = u16be(b, o + 2);
      if (len < 2) break;
      o += 2 + len;
    }
  }
  return null;
}

async function probeDimsAt(source: string): Promise<[number, number] | null> {
  if (!s3 || !s3Bucket) return null;
  try {
    const res = await s3.send(
      new GetObjectCommand({ Bucket: s3Bucket, Key: source, Range: "bytes=0-262143" }),
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) return null;
    try {
      const meta = await sharp(bytes).metadata();
      if (meta.width && meta.height) {
        return (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
      }
    } catch {}
    return parseImageDims(bytes);
  } catch {
    return null;
  }
}

export async function probeImageDims(key: string): Promise<[number, number] | null> {
  return (await probeDimsAt(key)) ?? (await probeDimsAt(previewKeyFor(key)));
}

const THUMBS_KEY = "thumbs.json";
export const THUMB_WIDTHS = [480, 960, 1440];
const THUMB_QUALITY = 75;
const THUMB_FORMAT = "webp";

export type ThumbSize = { w: number; h: number; key: string };
export type ThumbEntry = { key: string; w: number; h: number; sizes: ThumbSize[] };

export function thumbKeyFor(originalKey: string, width?: number): string {
  const base = originalKey.replace(/^drops\//, "").replace(/\.[^./]+$/, "");
  return width ? `thumbs/${base}-${width}w.${THUMB_FORMAT}` : `thumbs/${base}.${THUMB_FORMAT}`;
}

export async function getThumbs(): Promise<Record<string, ThumbEntry>> {
  const parsed = await getJson(THUMBS_KEY);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, ThumbEntry>) : {};
}

export async function recordThumbs(entries: Record<string, ThumbEntry>): Promise<void> {
  if (!s3 || !s3Bucket || Object.keys(entries).length === 0) return;
  const current = await getThumbs();
  for (const [key, entry] of Object.entries(entries)) current[key] = entry;
  await putJson(THUMBS_KEY, current);
}

export async function makeThumbSizes(
  input: Uint8Array,
): Promise<Array<{ target: number; data: Buffer; w: number; h: number }>> {
  const out: Array<{ target: number; data: Buffer; w: number; h: number }> = [];
  let cappedAt: number | null = null;
  for (const target of THUMB_WIDTHS) {
    if (cappedAt !== null && target > cappedAt) break;
    const rendered = await sharp(input)
      .rotate()
      .resize({ width: target, withoutEnlargement: true })
      .webp({ quality: THUMB_QUALITY })
      .toBuffer({ resolveWithObject: true });
    out.push({ target, data: rendered.data, w: rendered.info.width, h: rendered.info.height });
    if (rendered.info.width < target) cappedAt = rendered.info.width;
  }
  return out;
}

export async function generateThumb(originalKey: string): Promise<ThumbEntry | null> {
  if (!s3 || !s3Bucket) return null;
  for (const source of sourceKeysFor(originalKey)) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: s3Bucket, Key: source }));
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) continue;
      const renders = await makeThumbSizes(bytes);
      if (!renders.length) continue;
      const sizes: ThumbSize[] = [];
      for (const r of renders) {
        const key = thumbKeyFor(originalKey, r.target);
        await s3.send(
          new PutObjectCommand({
            Bucket: s3Bucket,
            Key: key,
            Body: r.data,
            ContentType: `image/${THUMB_FORMAT}`,
            CacheControl: "public, max-age=31536000, immutable",
          }),
        );
        sizes.push({ key, w: r.w, h: r.h });
      }
      const largest = sizes[sizes.length - 1];
      return { key: largest.key, w: largest.w, h: largest.h, sizes };
    } catch (err) {
      console.error(`thumb failed for ${originalKey} from ${source}:`, err);
    }
  }
  failedThumbs.set(originalKey, Date.now());
  return null;
}

const FAILED_RETRY_MS = 10 * 60 * 1000;
const failedThumbs = new Map<string, number>();
const inFlightThumbs = new Set<string>();
let processing: Promise<void> = Promise.resolve();

export function queueProcessing(keys: string[], limit = Infinity): Promise<void> {
  const fresh = [...new Set(keys)]
    .filter((k) => !inFlightThumbs.has(k) && Date.now() - (failedThumbs.get(k) ?? 0) >= FAILED_RETRY_MS)
    .slice(0, limit);
  if (!fresh.length) return processing;
  for (const k of fresh) inFlightThumbs.add(k);
  processing = processing
    .then(() => ensureProcessed(fresh))
    .then(() => undefined)
    .catch((err) => console.error("thumb processing failed:", err))
    .then(() => {
      for (const k of fresh) inFlightThumbs.delete(k);
      purgeFeatured();
    });
  return processing;
}

export async function ensureProcessed(keys: string[]): Promise<{ missing: string[] }> {
  const [thumbs, dims] = await Promise.all([getThumbs(), getDims()]);
  const needThumb = keys.filter((k) => !thumbs[k]?.key.endsWith(`.${THUMB_FORMAT}`));
  const needDims = keys.filter((k) => !dims[k] && IMAGE_EXT.test(k));
  const foundThumbs: Record<string, ThumbEntry> = {};
  const foundDims: Record<string, [number, number]> = {};
  const queue = [...new Set([...needThumb, ...needDims])];
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let key = queue.shift(); key; key = queue.shift()) {
        if (needThumb.includes(key)) {
          const t = await generateThumb(key);
          if (t) foundThumbs[key] = t;
        }
        if (needDims.includes(key)) {
          const d = await probeImageDims(key);
          if (d) foundDims[key] = d;
        }
      }
    }),
  );
  if (Object.keys(foundThumbs).length) await recordThumbs(foundThumbs);
  if (Object.keys(foundDims).length) await recordDims(foundDims);
  return { missing: needThumb.filter((k) => !foundThumbs[k]) };
}

export async function deleteMomentArtifacts(originalKey: string): Promise<void> {
  if (!s3 || !s3Bucket) return;
  const [thumbs, dims] = await Promise.all([getThumbs(), getDims()]);
  const entry = thumbs[originalKey];
  const thumbObjects = entry?.sizes?.length
    ? entry.sizes.map((s) => s.key)
    : [entry?.key ?? thumbKeyFor(originalKey)];
  await Promise.all([
    s3.send(
      new DeleteObjectCommand({ Bucket: s3Bucket, Key: previewKeyFor(originalKey) }),
    ),
    s3
      .send(
        new DeleteObjectCommand({
          Bucket: s3Bucket,
          Key: originHintKey(originalKey),
        }),
      )
      .catch(() => {}),
    ...thumbObjects.map((key) =>
      s3!.send(new DeleteObjectCommand({ Bucket: s3Bucket!, Key: key })).catch(() => {}),
    ),
  ]);
  const writes: Promise<void>[] = [
    setShowOverride(originalKey, null),
    setPlace(originalKey, null),
  ];
  if (thumbs[originalKey]) {
    delete thumbs[originalKey];
    writes.push(putJson(THUMBS_KEY, thumbs));
  }
  if (dims[originalKey]) {
    delete dims[originalKey];
    writes.push(putJson(DIMS_KEY, dims));
  }
  await Promise.all(writes);
}

export async function deleteMoment(key: string): Promise<void> {
  if (!s3 || !s3Bucket) return;
  await s3.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: key }));
  await deleteMomentArtifacts(key);
  const featured = await getFeatured();
  if (featured.includes(key)) await setFeatured(featured.filter((k) => k !== key));
  if ((await getOgKey()) === key) await setOgKey(null);
  purgeFeatured();
}

export async function renameMomentArtifacts(oldKey: string, newKey: string): Promise<void> {
  if (!s3 || !s3Bucket) return;
  try {
    await s3.send(
      new CopyObjectCommand({
        Bucket: s3Bucket,
        CopySource: `${s3Bucket}/${previewKeyFor(oldKey)}`,
        Key: previewKeyFor(newKey),
      }),
    );
    await s3.send(
      new DeleteObjectCommand({ Bucket: s3Bucket, Key: previewKeyFor(oldKey) }),
    );
  } catch {}
  try {
    await s3.send(
      new CopyObjectCommand({
        Bucket: s3Bucket,
        CopySource: `${s3Bucket}/${originHintKey(oldKey)}`,
        Key: originHintKey(newKey),
      }),
    );
    await s3.send(new DeleteObjectCommand({ Bucket: s3Bucket, Key: originHintKey(oldKey) }));
  } catch {}
  const [thumbs, dims, overrides, places] = await Promise.all([
    getThumbs(),
    getDims(),
    getShowOverrides(),
    getPlaces(),
  ]);
  if (places[oldKey]) {
    await setPlace(newKey, places[oldKey]);
    await setPlace(oldKey, null);
  }
  const writes: Promise<void>[] = [];
  if (overrides[oldKey]) {
    await setShowOverride(newKey, overrides[oldKey]);
    await setShowOverride(oldKey, null);
  }
  if (thumbs[oldKey]) {
    thumbs[newKey] = thumbs[oldKey];
    delete thumbs[oldKey];
    writes.push(putJson(THUMBS_KEY, thumbs));
  }
  if (dims[oldKey]) {
    dims[newKey] = dims[oldKey];
    delete dims[oldKey];
    writes.push(putJson(DIMS_KEY, dims));
  }
  await Promise.all(writes);
}

const VIEW_TTL = 21600;
export const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

const MEDIA_BASE = process.env.MOMENTS_MEDIA_BASE?.replace(/\/+$/, "");

export function signView(key: string) {
  return getSignedUrl(s3!, new GetObjectCommand({ Bucket: s3Bucket!, Key: key }), {
    expiresIn: VIEW_TTL,
  });
}

type CoreItem = {
  key: string;
  thumbKey?: string;
  thumbSizes?: ThumbSize[];
  previewKey?: string;
  city?: string;
  place?: string;
  visit?: string;
  leg?: string;
  w?: number;
  h?: number;
};

const getMomentsVersion = unstable_cache(
  async (): Promise<string> => {
    if (!s3 || !s3Bucket) return "";
    const etags = await Promise.all(
      [FEATURED_KEY, CITIES_KEY, THUMBS_KEY, SHOW_OVERRIDES_KEY, PLACES_KEY].map((key) =>
        s3!
          .send(new HeadObjectCommand({ Bucket: s3Bucket!, Key: key }))
          .then((res) => res.ETag ?? "")
          .catch(() => ""),
      ),
    );
    return etags.join("|");
  },
  ["moments-version"],
  { tags: ["moments-featured"], revalidate: 60 },
);

const getCore = unstable_cache(
  async (leg: string | undefined, _version: string): Promise<CoreItem[]> => {
    const featured = await getFeatured();
    const [dims, thumbs, previewList, cities, overrides, places, taken] = await Promise.all([
      getDims(),
      getThumbs(),
      listAll("previews/"),
      resolveCities(featured),
      getShowOverrides(),
      getPlaces(),
      getVideoTaken(),
    ]);
    const stops = await resolveStops(featured, cities, taken, overrides);
    const keys = leg ? rotateToLeg(featured, stops, cities, leg) : featured;
    const previewKeys = new Set(previewList.map((p) => p.key));

    return keys.map((key) => {
      const t = thumbs[key];
      const d = dims[key];
      const preview = previewKeys.has(previewKeyFor(key)) ? previewKeyFor(key) : undefined;
      const wh = t ? { w: t.w, h: t.h } : Array.isArray(d) ? { w: d[0], h: d[1] } : {};
      return {
        key,
        ...(t ? { thumbKey: t.key, thumbSizes: t.sizes } : {}),
        ...(preview ? { previewKey: preview } : {}),
        ...(cities[key] ? { city: cities[key] } : {}),
        ...(places[key] ? { place: places[key] } : {}),
        ...(stops[key]?.visit
          ? {
              visit: momentDate({
                city: cities[key],
                show: stops[key].show,
                offConcert: stops[key].offConcert,
                visit: stops[key].visit,
                shot: captureMs(key, taken),
              }),
            }
          : {}),
        ...(stops[key]?.leg ? { leg: stops[key].leg } : {}),
        ...wh,
      };
    });
  },
  ["moments-featured-core"],
  { tags: ["moments-featured"], revalidate: 86400 },
);

export type GalleryItem = {
  key: string;
  src?: string;
  srcSet?: string;
  city?: string;
  place?: string;
  visit?: string;
  leg?: string;
  w?: number;
  h?: number;
};

export async function getFeaturedGalleryItemsForShow(show: {
  city: string;
  region?: string | null;
  date: string;
}): Promise<GalleryItem[]> {
  const items = await getFeaturedGalleryItems();
  const label = showLabel({ city: show.city, region: show.region ?? "" });
  const visit = await visitOfShow(label, show.date);
  if (!visit) return [];
  const own = items.filter((i) => i.city === label && i.visit === visit);
  const leg =
    own.find((i) => i.leg)?.leg ??
    (await getShows()).find((s) => s.leg && s.date === show.date && showLabel(s) === label)?.leg ??
    undefined;
  if (!leg) return own;
  const groups = new Map<string, GalleryItem[]>();
  for (const i of items) {
    if (i.leg !== leg || !i.city || !i.visit) continue;
    const id = `${i.visit}|${i.city}`;
    groups.set(id, [...(groups.get(id) ?? []), i]);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  let start = ordered.findIndex(([id]) => id === `${visit}|${label}`);
  if (start < 0) {
    start = ordered.findIndex(([id]) => id.split("|")[0] > visit);
    if (start < 0) start = 0;
  }
  return [...ordered.slice(start), ...ordered.slice(0, start)].flatMap(([, g]) => g);
}

export async function getFeaturedGalleryItems(leg?: string): Promise<GalleryItem[]> {
  if (!s3 || !s3Bucket) return [];

  const core = await getCore(leg, await getMomentsVersion());

  const ready = core.filter((c) => c.thumbKey || c.previewKey || OG_VIDEO_EXT.test(c.key));

  return Promise.all(
    ready.map(async (c) => {
      const thumb = c.thumbKey
        ? MEDIA_BASE
          ? `${MEDIA_BASE}/${c.thumbKey}`
          : await signView(c.thumbKey)
        : c.previewKey
          ? await signView(c.previewKey)
          : undefined;
      const srcSet = c.thumbSizes?.length
        ? (
            await Promise.all(
              c.thumbSizes.map(async (s) => {
                const url = MEDIA_BASE ? `${MEDIA_BASE}/${s.key}` : await signView(s.key);
                return `${url} ${s.w}w`;
              }),
            )
          ).join(", ")
        : undefined;
      return {
        key: c.key,
        ...(thumb ? { src: thumb } : {}),
        ...(srcSet ? { srcSet } : {}),
        ...(c.city ? { city: c.city } : {}),
        ...(c.place ? { place: c.place } : {}),
        ...(c.visit ? { visit: c.visit } : {}),
        ...(c.leg ? { leg: c.leg } : {}),
        ...(c.w && c.h ? { w: c.w, h: c.h } : {}),
      };
    }),
  );
}
