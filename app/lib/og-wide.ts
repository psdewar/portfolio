import { formatEventDate } from "./dates";
import { getDoorLabel } from "./shows-shared";
import { LYRIST_MARK_D } from "../components/lyristMark";
import { SUBTITLE_LINE_1, SUBTITLE_LINE_2 } from "./poster-clean";
import { inlineAsset } from "../api/poster/html";

export const OG_WIDE = { W: 1200, H: 630 } as const;

const INK = "#0F1E33";
const LOGO_W = 2247 / 762;

export type OgWideProps = {
  date?: string;
  moreDates?: number;
  doorTime?: string | null;
  doorLabel?: string | null;
  venue?: string | null;
  venueLabel?: string | null;
  posterLine?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  hideHost?: boolean | null;
  invite?: boolean;
  photoSrc: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function fontFace(family: string, weight: number, file: string) {
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};src:url("${inlineAsset(`fonts/${file}`, "font/woff2")}") format("woff2")}`;
}

// Same venue/address resolution as PosterClean's band, minus layout planning.
export function ogWideBandLines(p: OgWideProps) {
  const cityLine = [p.city, p.region].map((s) => s?.trim()).filter(Boolean).join(", ");
  const rawVenue = p.posterLine?.trim() || p.venueLabel?.trim() || p.venue?.trim() || "";
  const rawStreet = p.address?.trim() || "";
  const leadNum = (v: string) => v.match(/^\d+/)?.[0];
  const venueIsStreet = !p.invite && !!leadNum(rawVenue) && (!rawStreet || leadNum(rawStreet) === leadNum(rawVenue));
  const venueLine = p.hideHost ? cityLine : venueIsStreet ? rawStreet || rawVenue : rawVenue;
  const streetLine = p.hideHost || venueIsStreet ? "" : rawStreet;
  const addressLine = p.hideHost ? "" : [streetLine, cityLine].filter(Boolean).join(", ");
  const hasDoors = !!(p.doorLabel || p.doorTime);
  return {
    date: p.date ? formatEventDate(p.date) : "",
    more: p.date && p.moreDates && p.moreDates > 0 ? `+${p.moreDates} more date${p.moreDates === 1 ? "" : "s"}` : "",
    doors: p.date && hasDoors ? getDoorLabel(p) : "",
    venue: venueLine,
    address: addressLine,
    venueChip: !p.hideHost && !!p.invite && !venueLine,
    addressChip: !p.hideHost && !!p.invite && !addressLine,
  };
}

const chip = (t: string) => `<span class="chip">${t}</span>`;

export function ogWideHtml(p: OgWideProps): string {
  const b = ogWideBandLines(p);
  const venue = b.venue ? esc(b.venue) : b.venueChip ? chip("Your venue") : "";
  const address = b.address ? esc(b.address) : b.addressChip ? chip("Your address") : "";
  const rows = [
    b.date && `<p>${esc(b.date)}</p>`,
    b.more && `<p class="m">${esc(b.more)}</p>`,
    b.doors && `<p class="m">${esc(b.doors)}</p>`,
    venue && `<p class="${b.date ? "gap" : ""}">${venue}</p>`,
    address && `<p class="m">${address}</p>`,
  ].filter(Boolean);
  const band = rows.length ? `<div class="band">${rows.join("")}</div>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFace("Parkinsans", 500, "parkinsans-500.woff2")}
${fontFace("Parkinsans", 800, "parkinsans-800.woff2")}
${fontFace("Fira Sans", 500, "fira-sans-500.woff2")}
*{margin:0;box-sizing:border-box}
body{width:${OG_WIDE.W}px;height:${OG_WIDE.H}px;display:flex;font-family:Parkinsans,sans-serif;background:#C4C4C5;color:${INK};overflow:hidden}
.l{flex:1;min-width:0;display:flex;flex-direction:column}
.top{padding:44px 0 0 56px}
.lock{display:block;height:34px;width:auto}
.lock text{font-family:"Fira Sans",sans-serif}
h1{margin:20px 0 0;font-weight:800;font-size:92px;line-height:.9;letter-spacing:-.02em}
.sub{margin:18px 0 0;font-weight:500;font-size:22px;line-height:1.35;color:#3F4E60}
.band{margin-top:auto;background:${INK};color:#F2F4F7;padding:26px 56px 30px}
.band p{font-weight:500;font-size:27px;line-height:1.25}
.band .m{color:#A8BED6;margin-top:7px}
.band .gap{margin-top:14px}
.chip{display:inline-block;line-height:1;padding:0 12px;border-radius:8px;background:rgba(255,255,255,.1);border:2px dashed rgba(255,255,255,.45)}
.ph{width:420px;height:${OG_WIDE.H}px;object-fit:cover;object-position:50% 30%;display:block}
</style></head><body>
<div class="l"><div class="top">
<svg class="lock" role="img" aria-label="Lyrist Records presents" viewBox="0 0 9 1"><path d="${LYRIST_MARK_D}" fill="${INK}" fill-rule="evenodd" transform="scale(${LOGO_W / 2247})"/><text x="3.1242" y="0.7165" font-size="0.7445" font-weight="500" fill="${INK}">Records</text><text x="6.0" y="0.7165" font-size="0.7445" font-weight="500" fill="${INK}">presents</text></svg>
<h1>FROM THE<br>GROUND UP</h1>
<p class="sub">${SUBTITLE_LINE_1}<br>${SUBTITLE_LINE_2}</p></div>
${band}</div>
<img class="ph" src="${p.photoSrc}" alt="">
</body></html>`;
}

// Custom artwork replaces the whole preview, letterboxed on a blurred copy.
export function ogWideCustomHtml(src: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}
body{width:${OG_WIDE.W}px;height:${OG_WIDE.H}px;background:#0a0a0a;position:relative;overflow:hidden}
img{position:absolute;inset:0;width:100%;height:100%}
.f{object-fit:cover;filter:blur(40px) brightness(.6);transform:scale(1.2)}
.c{object-fit:contain}
</style></head><body><img class="f" src="${src}" alt=""><img class="c" src="${src}" alt=""></body></html>`;
}
