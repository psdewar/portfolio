import fs from "node:fs";
import nodePath from "node:path";
import { formatEventDate } from "../../lib/dates";
import { getDoorLabel, getPosterLocation, locationExtraLines } from "../../lib/shows";
import { DEFAULT_TAGLINE, INVITE_HEADLINE } from "../../lib/poster-defaults";
import { normalizeVenueImg, allowedVenueImgUrl } from "../../lib/venue-img";
import { qrDataUrl } from "../../lib/qr";
import { LOCKUP_CSS, lockupHtml } from "../../lib/lockup";
import { createElement } from "react";
import PosterClean, { type PosterCleanProps } from "../../components/PosterClean";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { s3, s3Bucket } from "../shared/s3";

const PRINT_BG_KEY = "drops/c62f704c4f682e233c049171fb76d0220339c4900fcb666ae7a2cc522f2594b0.jpg";

export async function printBgSrc(): Promise<string> {
  if (!s3) throw new Error("S3 not configured");
  const res = await s3.send(new GetObjectCommand({ Bucket: s3Bucket, Key: PRINT_BG_KEY }));
  const bytes = await res.Body!.transformToByteArray();
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
}

const MAX_VENUE_IMG_BYTES = 5 * 1024 * 1024;

const dataUrlCache = new Map<string, string>();
export function inlineAsset(publicRelativePath: string, mime: string): string {
  const cached = dataUrlCache.get(publicRelativePath);
  if (cached) return cached;
  const filePath = nodePath.join(process.cwd(), "public", publicRelativePath);
  const dataUrl = `data:${mime};base64,${fs.readFileSync(filePath).toString("base64")}`;
  dataUrlCache.set(publicRelativePath, dataUrl);
  return dataUrl;
}

function venueMime(path: string): string {
  const p = path.toLowerCase();
  return p.endsWith(".png")
    ? "image/png"
    : p.endsWith(".jpg") || p.endsWith(".jpeg")
      ? "image/jpeg"
      : p.endsWith(".svg")
        ? "image/svg+xml"
        : "image/webp";
}

// Resolve a venue logo to an inlined data URL. Accepts a /public-relative path,
// an absolute image URL, or a Wikimedia Commons "File:" page link. Remote images
// are fetched and base64-inlined so the Playwright render has no network
// dependency, matching how every other poster asset is embedded. Blank yields "".
export async function inlineVenueImg(input: string): Promise<string> {
  const p = normalizeVenueImg(input);
  if (!p) return "";
  if (p.startsWith("data:")) return p;
  if (/^https?:\/\//i.test(p)) {
    const cached = dataUrlCache.get(p);
    if (cached) return cached;
    const url = allowedVenueImgUrl(p);
    if (!url) throw new Error(`venue image host not allowed: ${p}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`venue image fetch failed: ${res.status} ${p}`);
    // Re-validate after redirects (Commons Special:FilePath -> upload host).
    if (!allowedVenueImgUrl(res.url)) {
      throw new Error(`venue image redirected to disallowed host: ${res.url}`);
    }
    const mime = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!mime.startsWith("image/")) throw new Error(`venue image not an image: ${mime || "unknown"}`);
    const declaredLen = Number(res.headers.get("content-length"));
    if (declaredLen > MAX_VENUE_IMG_BYTES) throw new Error("venue image too large");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_VENUE_IMG_BYTES) throw new Error("venue image too large");
    const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
    dataUrlCache.set(p, dataUrl);
    return dataUrl;
  }
  return inlineAsset(p, venueMime(p));
}

function fontFace(family: string, weight: number, filename: string): string {
  const src = inlineAsset(`fonts/${filename}`, "font/woff2");
  return `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; src: url("${src}") format('woff2'); }`;
}

function fontHead(): string {
  return `<style>
    ${fontFace("Parkinsans", 500, "parkinsans-500.woff2")}
    ${fontFace("Parkinsans", 700, "parkinsans-700.woff2")}
    ${fontFace("Parkinsans", 800, "parkinsans-800.woff2")}
    ${fontFace("Fira Sans", 500, "fira-sans-500.woff2")}
    ${fontFace("Space Mono", 400, "space-mono-400.woff2")}
  </style>`;
}

import { POSTER_DIMS, PRINT_ZOOM, PRINT_PAGE, type PosterFormat } from "../../lib/poster-formats";
export { POSTER_DIMS, type PosterFormat };

export const HIDE_DETAILS_CSS = ".bottom-overlay { display: none; } .details { display: none; }";

export const printPageCss = (W: number, H: number) =>
  `body { display: block; width: ${Math.round(W * PRINT_ZOOM)}px; height: ${Math.round(H * PRINT_ZOOM)}px; min-height: 0; overflow: hidden; } .poster { transform: scale(${PRINT_ZOOM}); transform-origin: 0 0; }`;

export function posterPdfOptions(format: PosterFormat) {
  const { W, H } = POSTER_DIMS[format];
  return format === "print"
    ? {
        viewport: { width: Math.round(W * PRINT_ZOOM), height: Math.round(H * PRINT_ZOOM) },
        pageSize: PRINT_PAGE,
      }
    : { viewport: { width: W, height: H }, pageFormat: "Letter" as const };
}

export function wideBannerCss(): string {
  return `.poster-bg { object-position: center 37.5%; } ${HIDE_DETAILS_CSS} .content { padding: 36px 42px; } .lockup { --lockup-h: 33px; } .presents { font-size: 15px; margin-bottom: 12px; margin-top: 12px; } .title-from { font-size: 39px; } .title-big { font-size: 108px; } .title-accent { width: 96px; height: 4.5px; margin: 9px 0 10.5px; } .the-concert { font-size: 15px; } .theme-topright { font-size: 15px; top: 36px; right: 42px; }`;
}

export type PosterOptions = {
  label?: string;
  format?: PosterFormat;
  tags?: string;
  doorsOpenOverride?: string;
  venueImgSrc?: string;
  venueImgWidth?: number;
  venueImgOffsetY?: number;
  centerLogo?: boolean;
  taglineAlign?: string;
  scale?: number;
  // Inlined custom artwork that replaces the generated poster.
  posterImgSrc?: string;
  // Inlined photo behind the generated poster, replacing the default concert shot.
  bgImgSrc?: string;
  // Press-kit invite: no date to announce, so the poster asks for one instead.
  invite?: boolean;
  posterLine?: string | null;
  hideDetails?: boolean;
};

type PosterShow = Parameters<typeof posterHtml>[0];

export function cleanPosterPhoto(): string {
  return inlineAsset("images/home/new-era-1.jpg", "image/jpeg");
}

export async function cleanPosterDocument({
  hideDetails,
  ...props
}: PosterCleanProps & { hideDetails?: boolean }): Promise<string> {
  const { W } = POSTER_DIMS.pdf;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const body = renderToStaticMarkup(createElement(PosterClean, props));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  ${fontHead()}
  <style>
    :root { --font-parkinsans: "Parkinsans"; --font-fira-sans: "Fira Sans"; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: ${W}px; }
    ${hideDetails ? ".pc-band { display: none; }" : ""}
  </style>
</head>
<body>${body}</body>
</html>`;
}

function cleanPosterHtml(show: PosterShow, opts: PosterOptions): Promise<string> {
  return cleanPosterDocument({
    city: show.city ?? undefined,
    region: show.region ?? undefined,
    venue: show.venue ?? undefined,
    venueLabel: show.venueLabel ?? undefined,
    posterLine: opts.posterLine ?? undefined,
    address: show.address ?? undefined,
    hideHost: !!show.hideHost,
    date: show.date,
    doorTime: show.doorTime,
    doorLabel: opts.doorsOpenOverride || show.doorLabel || undefined,
    tags: opts.tags,
    invite: opts.invite,
    slug: show.slug,
    showQr: true,
    hideDetails: opts.hideDetails,
    photoSrc: opts.bgImgSrc || cleanPosterPhoto(),
    qrSrc: qrDataUrl(show.slug ? `/rsvp/${show.slug}` : "/rsvp"),
  });
}

export function posterHtml(
  // A press-kit invite is a location-less draft: the host supplies date, venue,
  // and city at confirmation, so every detail field can still be empty here.
  show: {
    slug?: string;
    date?: string;
    venue?: string | null;
    venueLabel?: string | null;
    hideHost?: boolean | null;
    doorLabel?: string | null;
    address?: string | null;
    city?: string | null;
    region?: string | null;
    doorTime?: string;
  },
  opts: PosterOptions = {},
): string | Promise<string> {
  const {
    label,
    format = "pdf",
    tags = "",
    doorsOpenOverride = "",
    venueImgSrc = "",
    venueImgWidth,
    venueImgOffsetY,
    centerLogo = false,
    taglineAlign = "left",
    scale = 1,
    posterImgSrc = "",
    bgImgSrc = "",
    invite = false,
    posterLine,
    hideDetails = false,
  } = opts;
  const { W, H } = POSTER_DIMS[format];
  const isPrint = format === "print";
  const printCss = isPrint ? printPageCss(W, H) : "";
  const detailCss = (k: number) => {
    const px = (n: number) => `${Math.round(n * k * 4) / 4}px`;
    return `.content { padding: ${px(24)} ${px(28)}; } .lockup { --lockup-h: ${px(22)}; margin-bottom: ${px(4)}; } .presents { font-size: ${px(10)}; margin-bottom: ${px(8)}; margin-top: ${px(8)}; } .title-from { font-size: ${px(26)}; } .title-accent { width: ${px(64)}; height: ${px(3)}; margin: ${px(6)} 0 ${px(7)}; } .the-concert { font-size: ${px(10)}; } .venue-img { height: ${px(110)}; max-width: ${px(220)}; margin: ${px(14)} 0 ${px(10)}; } .theme-topright { top: ${px(24)}; right: ${px(28)}; font-size: ${px(10)}; transform: translateY(${px(-2.5)}); } .bottom-left { gap: ${px(10)}; } .tags { font-size: ${px(10)}; } .detail-value { font-size: ${px(14)}; } .detail-value.date { font-size: ${px(20)}; white-space: nowrap; } .detail-value.date.long { font-size: ${px(17)}; } .detail-value.date.invite { font-size: ${px(26)}; } .bottom-left.three-line .detail-value { font-size: ${px(14)}; } .bottom-left.three-line .detail-value.date { font-size: ${px(22)}; } .bottom-left.three-line .detail-value.date.long { font-size: ${px(17)}; } .bottom-left .detail-value.location { font-size: ${px(14 * scale)}; } .qr-section { gap: ${px(8)}; flex-shrink: 0; } .qr-code { width: calc(${px(92)} + var(--loc-extra, 0) * ${px(14 * scale * 1.4)}); height: calc(${px(92)} + var(--loc-extra, 0) * ${px(14 * scale * 1.4)}); } .qr-label { font-size: ${px(10)}; }`;
  };

  // Custom artwork stands in for the whole poster, letterboxed on the poster
  // background so art drawn at another aspect ratio is never cropped.
  if (posterImgSrc) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #111; display: flex; justify-content: center; align-items: flex-start; min-height: 100vh; }
    .poster { width: ${W}px; height: ${H}px; position: relative; overflow: hidden; background: #0a0a0a; }
    .poster-fill, .poster-custom { position: absolute; inset: 0; width: 100%; height: 100%; }
    .poster-fill { object-fit: cover; filter: blur(40px) brightness(0.6); transform: scale(1.2); }
    .poster-custom { object-fit: contain; }
    ${printCss}
  </style>
</head>
<body>
  <div class="poster"><img src="${posterImgSrc}" alt="" class="poster-fill" /><img src="${posterImgSrc}" alt="" class="poster-custom" /></div>
</body>
</html>`;
  }
  if (format === "pdf") return cleanPosterHtml(show, opts);
  const isWideBanner = format === "fb" || format === "fbe";
  // Venue logo replaces the tagline suffix when both are present (matches the pamphlet).
  const showVenueImg = !!venueImgSrc && !isWideBanner && format !== "eb";
  const venueImgRules = [
    venueImgWidth ? `width:${venueImgWidth}px;height:auto;max-width:none` : "",
    venueImgOffsetY ? `transform:translateY(${venueImgOffsetY}px)` : "",
  ]
    .filter(Boolean)
    .join(";");
  const venueImgStyle = venueImgRules ? ` style="${venueImgRules}"` : "";
  const bgSrc =
    bgImgSrc ||
    inlineAsset(
      isWideBanner ? "Jan23OpenMicNight-07_Original.JPEG" : "Jan23OpenMicNight-08_Original.jpg",
      "image/jpeg",
    );
  const lockupSrc = inlineAsset("lyrist-trademark-white.png", "image/png");
  const loc = getPosterLocation(show, posterLine);
  const location =
    loc.label ?? `${loc.prefix}<span style="white-space:nowrap">${loc.cityRegion}</span>`;
  const hasLocation = !!(loc.label || loc.prefix || loc.cityRegion);
  const tagsList = tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3);
  const taglineLines = (label || DEFAULT_TAGLINE).split("\n");
  const taglineDivs = taglineLines
    .map((line) => `        <div class="the-concert">${line}</div>`)
    .join("\n");

  // Without a date there is nothing to announce: an invite asks for one, anything
  // else drops the block rather than print placeholders. Matches the <Poster>.
  const detailsBlock = invite
    ? `<div class="details">
        <div class="detail-value date invite">${INVITE_HEADLINE}</div>
      </div>`
    : show.date
    ? `<div class="details">
        <div class="bottom-row" style="--loc-extra:${locationExtraLines(loc.label)}">
          <div class="bottom-left${tagsList.length ? "" : " three-line"}">
            ${tagsList.length ? `<div class="tags">${tagsList.join(" · ")}</div>` : ""}
            <div class="detail-value date${formatEventDate(show.date).length >= 25 ? " long" : ""}">${formatEventDate(show.date)}</div>
            ${hasLocation ? `<div class="detail-value location">${location}</div>` : ""}
            <div class="detail-value">${doorsOpenOverride || getDoorLabel(show)}</div>
          </div>
          <div class="qr-section">
            <div class="qr-label">peytspencer.com/rsvp</div>
            <img src="${qrDataUrl(show.slug ? `/rsvp/${show.slug}` : "/rsvp")}" alt="QR Code" class="qr-code" />
          </div>
        </div>
      </div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  ${fontHead()}
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #111; display: flex; justify-content: center; align-items: flex-start; min-height: 100vh; padding: 0; }
    .poster { width: ${W}px; height: ${H}px; position: relative; overflow: hidden; font-family: "Parkinsans", sans-serif; background: #0a0a0a; --font-fira-sans: "Fira Sans"; }
    .poster-bg { position: absolute; top: 0; right: 0; width: 100%; height: 100%; object-fit: cover; object-position: center; z-index: 1; }
    .photo-overlay { position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: linear-gradient(to right, rgba(10,10,10,0.85) 0%, rgba(10,10,10,0.65) 15%, rgba(10,10,10,0.22) 45%, transparent 70%); z-index: 3; }
    .bottom-overlay { position: absolute; bottom: 0; left: 0; width: 100%; height: 40%; background: linear-gradient(to top, rgba(10,10,10,0.9) 0%, rgba(10,10,10,0.75) 25%, rgba(10,10,10,0.4) 55%, transparent 100%); z-index: 4; }
    .content { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; padding: 24px 28px; }
    ${LOCKUP_CSS}
    .lockup { --lockup-h: 22px; margin-bottom: 4px; }
    .presents { font-family: "Space Mono", monospace; font-size: 10px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: #e0b860; margin-bottom: 8px; margin-top: 8px; }
    .title-block { margin-bottom: auto; }
    .title-from { font-size: 26px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #d4a553; line-height: 0.9; }
    .title-big { font-size: 72px; font-weight: 800; line-height: 0.9; letter-spacing: -0.01em; color: #f0ede6; text-transform: uppercase; margin-left: -2px; }
    .title-accent { width: 64px; height: 3px; background: linear-gradient(to right, #d4a553, #e0b860); margin: 6px 0 7px; }
    .the-concert { font-family: "Space Mono", monospace; font-size: 10px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: #e0b860; }
    .tagline-block { width: fit-content; text-align: ${taglineAlign}; text-align-last: ${taglineAlign}; }
    .venue-img { display: block; height: 110px; width: auto; max-width: 220px; margin: 14px 0 10px; object-fit: contain; }
    .theme-topright { position: absolute; top: 24px; right: 28px; text-align: right; font-family: "Space Mono", monospace; font-size: 10px; font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; color: #f0ede6; line-height: 1.6; transform: translateY(-2.5px); will-change: transform; }
    .details { margin-top: auto; width: 100%; }
    .bottom-row { display: flex; justify-content: space-between; align-items: stretch; }
    .bottom-left { display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
    .tags { font-family: "Space Mono", monospace; font-size: 10px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: #e0b860; line-height: 1; }
    .detail-value { font-size: 14px; font-weight: 500; color: #f0ede6; letter-spacing: 0.02em; }
    .detail-value.date { font-size: 20px; font-weight: 700; color: #f0ede6; }
    .detail-value.date.invite { font-size: 26px; text-transform: uppercase; }
    .bottom-left.three-line .detail-value { font-size: 14px; }
    .bottom-left .detail-value.location { font-size: ${14 * scale}px; line-height: 1.4; white-space: pre-line; }
    .bottom-left.three-line .detail-value.date { font-size: 22px; }
    .qr-section { display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between; gap: 8px; }
    .qr-code { width: calc(92px + var(--loc-extra, 0) * ${14 * scale * 1.4}px); height: calc(92px + var(--loc-extra, 0) * ${14 * scale * 1.4}px); }
    .qr-label { font-family: "Space Mono", monospace; font-size: 10px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; color: #f0ede6; text-align: center; line-height: 1; }
    ${isPrint || format === "ig" || format === "yt" ? detailCss(W / 480) : ""}
    ${format === "ig" ? ".title-big { font-size: 66px; }" : ""}
    ${format === "yt" ? ".title-from { font-size: 19.5px; } .title-big { font-size: 54px; }" : ""}
    ${format === "eb" ? `.poster-bg { object-position: center 37.5%; } ${HIDE_DETAILS_CSS} .content { padding: 36px 42px; } .lockup { --lockup-h: 33px; } .presents { font-size: 15px; margin-bottom: 12px; margin-top: 12px; } .title-from { font-size: 39px; } .title-big { font-size: 108px; } .title-accent { width: 96px; height: 4.5px; margin: 9px 0 10.5px; } .the-concert { font-size: 15px; } .theme-topright { font-size: 15px; top: 36px; right: 42px; }` : ""}
    ${format === "fb" || format === "fbe" ? wideBannerCss() : ""}
    ${format === "fbe" ? ".poster-bg { object-position: center 61%; } .title-big { font-size: 84px; }" : ""}
    ${format === "fb" ? ".poster-bg { object-position: center 53%; } .presents { font-size: 10px; margin-top: 6px; margin-bottom: 6px; } .title-from { font-size: 24px; } .title-big { font-size: 60px; } .title-accent { height: 3px; width: 60px; margin: 5px 0 5px; } .the-concert { font-size: 10px; } .theme-topright { font-size: 10px; } .lockup { margin-top: auto; } .title-block { margin-bottom: 0; } .bottom-overlay { display: block; }" : ""}
    ${printCss}
    ${hideDetails ? HIDE_DETAILS_CSS : ""}
  </style>
</head>
<body>
  <div class="poster">
    <img src="${bgSrc}" alt="" class="poster-bg" />
    <div class="photo-overlay"></div>
    <div class="bottom-overlay"></div>
    <div class="content">
      <div class="theme-topright">
        <div>rap concert for all ages</div>
        <div>by software engineer</div>
        <div>peyt spencer</div>
      </div>
      ${lockupHtml(lockupSrc)}
      <div class="presents">presents</div>
      <div class="title-block">
        <div class="title-from">From The</div>
        <div class="title-big">Ground</div>
        <div class="title-big" style="margin-bottom:0">Up</div>
        <div class="title-accent"></div>
        <div class="tagline-block" id="tagline-block">
${taglineDivs}
        </div>${
          showVenueImg
            ? centerLogo
              ? `\n        <div class="venue-wrap" id="venue-wrap"><img src="${venueImgSrc}" alt="" class="venue-img"${venueImgStyle} /></div>`
              : `\n        <img src="${venueImgSrc}" alt="" class="venue-img"${venueImgStyle} />`
            : ""
        }
      </div>
      ${detailsBlock}
    </div>
  </div>
${
  centerLogo && showVenueImg
    ? `  <script>
    window.addEventListener('load', function () {
      var t = document.getElementById('tagline-block');
      var w = document.getElementById('venue-wrap');
      if (t && w) { w.style.width = t.offsetWidth + 'px'; w.style.display = 'flex'; w.style.justifyContent = 'center'; }
    });
  </script>
`
    : ""
}</body>
</html>`;
}
