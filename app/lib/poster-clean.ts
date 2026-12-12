export const FTGU_SUBTITLE =
  "An all-ages rap concert by software engineer Peyt Spencer";

const SUBTITLE_BREAK = FTGU_SUBTITLE.indexOf(" by ");
export const SUBTITLE_LINE_1 = FTGU_SUBTITLE.slice(0, SUBTITLE_BREAK);
export const SUBTITLE_LINE_2 = FTGU_SUBTITLE.slice(SUBTITLE_BREAK + 1);

export const PC_TEXT = 2.6;
const PC_CONTENT_W = 100 - 2 * 5.5;
const PC_COLUMN_GAP = 4;
const PC_ADV = 0.573;
const PC_ADV_MEAN = 0.52;
const PC_ADV_WRAP = 0.55;
const PC_ADV_RIGHT = 0.49;
const PC_MIN_RATIO = 0.8;
const PC_QR_W = 22;
const PC_QR_PAD_X = 0.9;
const PC_QR_MODULE = (PC_QR_W - 2 * PC_QR_PAD_X) / 66;

const floor3 = (n: number) => Math.floor(n * 1000) / 1000;

const PC_MAX_LEFT_LINES = 4;
const PC_LEG_GAP = 3;

const linesAt = (len: number, leftW: number, ratio: number) =>
  len ? Math.max(1, Math.ceil((len * PC_ADV * PC_TEXT * ratio) / leftW)) : 0;

export type BandFit = { stacked: boolean; venue: number; address: number };

const addressLines = (street: string, city: string, width: number, ratio: number) => {
  const whole = street && city ? `${street}, ${city}` : street || city;
  if (!street || !city) return linesAt(whole.length, width, ratio);
  const one = linesAt(whole.length, width, ratio);
  return one === 1 ? 1 : linesAt(street.length + 1, width, ratio) + linesAt(city.length, width, ratio);
};

function shrinkToBudget(venueLen: number, street: string, city: string, width: number, budget: number) {
  const out = { venue: 1, address: 1 };
  const venueLines = () => linesAt(venueLen, width, out.venue);
  const addrLines = () => addressLines(street, city, width, out.address);
  while (venueLines() + addrLines() > budget) {
    const key = venueLines() >= addrLines() ? "venue" : "address";
    if (out[key] <= PC_MIN_RATIO) break;
    const n = key === "venue" ? venueLines() : addrLines();
    const len = key === "venue" ? venueLen : Math.max(street.length + 1, city.length);
    const fit = floor3(((n - 1) * width) / (len * PC_ADV * PC_TEXT));
    const next = key === "address" && n > 2 ? floor3(out.address - 0.02) : fit;
    out[key] = Math.max(PC_MIN_RATIO, Math.min(next, floor3(out[key] - 0.001)));
  }
  return out;
}

export function fitBand(rightLen: number, rightLines: number, venue: string, street: string, city: string): BandFit {
  const leftW = PC_CONTENT_W - (rightLen ? rightLen * PC_ADV_MEAN * PC_TEXT + PC_COLUMN_GAP : 0);
  const oneLine = (len: number) => len * PC_ADV_MEAN * PC_TEXT <= leftW;
  const addressLen = street && city ? street.length + city.length + 2 : street.length + city.length;
  const stacked = !oneLine(venue.length) || !oneLine(addressLen) || rightLines > PC_MAX_LEFT_LINES;
  if (!stacked) return { stacked, venue: 1, address: 1 };
  return { stacked, ...shrinkToBudget(venue.length, street, city, PC_CONTENT_W, Math.max(2, PC_MAX_LEFT_LINES - rightLines)) };
}

const wrapLines = (text: string, width: number) => {
  if (!text) return 0;
  const charW = PC_ADV_WRAP * PC_TEXT;
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const w = word.length * charW;
    const next = used ? used + charW + w : w;
    if (used && next > width) {
      lines += 1;
      used = w;
    } else used = next;
  }
  return lines;
};

export function planCityPlacement(rightLen: number, rightRows: number, venue: string, street: string, city: string): "left" | "right" | "stacked" {
  const rightW = (len: number) => (len ? len * PC_ADV_RIGHT * PC_TEXT + PC_COLUMN_GAP : 0);
  const leftW = PC_CONTENT_W - rightW(rightLen);
  const whole = street ? `${street}, ${city}` : city;
  const addrLines = wrapLines(whole, leftW) === 1 ? 1 : wrapLines(street, leftW) + 1;
  if (rightRows <= PC_MAX_LEFT_LINES && wrapLines(venue, leftW) + addrLines <= 3) return "left";
  const leftW2 = PC_CONTENT_W - rightW(Math.max(rightLen, city.length));
  if (rightRows + 1 <= PC_MAX_LEFT_LINES && wrapLines(venue, leftW2) + wrapLines(street, leftW2) <= PC_MAX_LEFT_LINES) return "right";
  return "stacked";
}

export const PC_MAX_LEG_ROWS = 4;
export const PC_ALL_DATES_LINE = "All dates at peytspencer.com/rsvp";

export const PC_QR_CAPTION_SIZE = 1.568;

export const POSTER_CLEAN_CSS = `
.pc { --pc-text: calc(${PC_TEXT} * var(--pu)); --wall: #C4C4C5; --ink: #0F1E33; --slate: #3F4E60; --band-text: #F2F4F7; --band-muted: #A8BED6; --accent: #7FA6D3;
  position: relative; width: 100%; container-type: inline-size; --pu: 1cqw; overflow: hidden; background: var(--wall); color: var(--ink);
  display: flex; flex-direction: column; font-family: var(--font-parkinsans), "Parkinsans", sans-serif; }
.pc * { box-sizing: border-box; margin: 0; }
.pc-top { position: absolute; top: 0; left: 0; right: 0; z-index: 2; padding: calc(4.5 * var(--pu)) calc(5.5 * var(--pu)) 0; }
.pc-lockup { display: block; height: calc(var(--pc-text) * 1.3273); width: auto; margin-left: calc(-0.0229 * var(--pu)); }
.pc-lockup text { font-family: var(--font-fira-sans), "Fira Sans", sans-serif; }
.pc-title { margin: calc(1.25 * var(--pu)) 0 0 -0.0535em; font-weight: 800; font-size: calc(6.979 * var(--pu)); line-height: 0.88; letter-spacing: -0.02em; color: var(--ink); white-space: nowrap; }
.pc-sub { margin: calc(0.8 * var(--pu)) 0 0 -0.073em; white-space: nowrap; font-weight: 500; font-size: var(--pc-text); line-height: 1.35; color: var(--slate); }
.pc-photo { position: absolute; left: 0; top: calc(-20.5 * var(--pu)); width: calc(100 * var(--pu)); height: auto; display: block; }
.pc-band { position: relative; z-index: 2; margin-top: auto; padding: calc(2.3 * var(--pu)) calc(5.5 * var(--pu)) calc(1.9 * var(--pu)); background: var(--ink); color: var(--band-text); }
.pc-cols { display: flex; align-items: flex-start; column-gap: calc(${PC_COLUMN_GAP} * var(--pu)); }
.pc-left { flex: 1 1 0; min-width: 0; }
.pc-right-col { flex: 0 0 auto; }
.pc-right { text-align: right; white-space: nowrap; margin-right: -0.0549em; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; color: var(--band-muted); }
.pc-right + .pc-right { margin-top: calc(var(--pc-text) * 0.35); }
.pc-date { color: var(--band-text); }
.pc-nights { display: grid; grid-template-columns: auto auto; column-gap: calc(2 * var(--pu)); row-gap: calc(var(--pc-text) * 0.35); justify-content: end; align-items: baseline; }
.pc-nights-date, .pc-nights-doors { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; }
.pc-nights-date { color: var(--band-text); }
.pc-nights-doors { color: var(--band-muted); margin-right: -0.0549em; }
.pc-stacked { flex-direction: column; row-gap: calc(var(--pc-text) * 0.35); }
.pc-stacked .pc-left { width: 100%; flex: none; }
.pc-stacked .pc-right-col { order: -1; display: flex; justify-content: space-between; width: 100%; }
.pc-stacked .pc-right { margin-right: 0; margin-left: -0.0206em; text-align: left; }
.pc-stacked .pc-nights { justify-content: start; }
.pc-stacked .pc-nights-date { text-align: left; margin-left: -0.0206em; }
.pc-stacked .pc-nights-doors { text-align: left; margin-right: 0; }
.pc-nights + .pc-right { margin-top: calc(var(--pc-text) * 0.35); }
.pc-stacked .pc-right-col { flex-wrap: wrap; column-gap: calc(2 * var(--pu)); }
.pc-stacked .pc-nights + .pc-right { flex-basis: 100%; text-align: left; margin-left: -0.0206em; margin-right: 0; }
.pc-stacked .pc-right + .pc-right { margin-top: 0; margin-left: 0; margin-right: -0.0549em; }
.pc-venue { margin-left: -0.0206em; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; color: var(--band-text); text-wrap: balance; }
.pc-address { margin-left: -0.0428em; margin-top: calc(var(--pc-text) * 0.35); font-weight: 500; font-size: var(--pc-text); line-height: 1.25; color: var(--band-muted); }
.pc-city-part { white-space: nowrap; }
.pc-leg { display: grid; grid-template-columns: auto auto minmax(0, 1fr); column-gap: calc(${PC_LEG_GAP} * var(--pu)); row-gap: calc(var(--pc-text) * 0.35); align-items: baseline; }
.pc-leg-date, .pc-leg-place { font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; color: var(--band-text); }
.pc-leg-date { margin-left: -0.0206em; }
.pc-leg-venue { min-width: 0; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; color: var(--band-muted); text-wrap: balance; }
.pc-leg-all { grid-column: 1 / -1; font-weight: 500; font-size: var(--pc-text); line-height: 1.25; margin-left: -0.0206em; color: var(--band-text); }
.pc-qr { position: absolute; right: calc(5.5 * var(--pu)); bottom: 100%; display: grid; width: calc(${PC_QR_W} * var(--pu)); padding: calc(0.98 * var(--pu)) calc(${PC_QR_PAD_X} * var(--pu)) calc(${(4 * PC_QR_MODULE + 0.72).toFixed(2)} * var(--pu)); background: #fff; border-radius: calc(0.6 * var(--pu)) calc(0.6 * var(--pu)) 0 0; }
.pc-qr-img { display: block; width: 100%; aspect-ratio: 1; }
.pc-qr-tag { margin-top: calc(${(PC_QR_PAD_X - 0.44).toFixed(2)} * var(--pu)); text-align: center; font-weight: 700; font-size: calc(${PC_QR_CAPTION_SIZE} * var(--pu)); line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-qr-tag + .pc-qr-cap { margin-top: 0; }
.pc-qr-cap { margin-top: calc(-${(3 * PC_QR_MODULE).toFixed(2)} * var(--pu)); text-align: center; font-weight: 500; font-size: calc(${PC_QR_CAPTION_SIZE} * var(--pu)); line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-chip { display: inline-block; line-height: 1; padding: 0 calc(1.2 * var(--pu)); border-radius: calc(0.8 * var(--pu)); background: rgba(255,255,255,0.10); border: calc(0.15 * var(--pu)) dashed rgba(255,255,255,0.45); color: inherit; }
.pc-venue .pc-chip { margin-left: 0.0206em; }
.pc-address .pc-chip { margin-left: 0.0428em; }
`;
