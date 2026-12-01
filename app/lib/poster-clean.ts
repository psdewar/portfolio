export const FTGU_SUBTITLE =
  "An all-ages rap concert by software engineer Peyt Spencer";

const SUBTITLE_BREAK = FTGU_SUBTITLE.indexOf(" by ");
export const SUBTITLE_LINE_1 = FTGU_SUBTITLE.slice(0, SUBTITLE_BREAK);
export const SUBTITLE_LINE_2 = FTGU_SUBTITLE.slice(SUBTITLE_BREAK + 1);

export const PC_TEXT = 2.6;
const PC_CONTENT_W = 100 - 2 * 5.5;
const PC_COLUMN_GAP = 4;
const PC_ADV = 0.573;
const PC_MIN_RATIO = 0.8;
const PC_WRAP_MIN_RAW = 0.55;
const PC_QR_W = 22;
const PC_QR_PAD_X = 0.9;
const PC_QR_MODULE = (PC_QR_W - 2 * PC_QR_PAD_X) / 66;

const floor3 = (n: number) => Math.floor(n * 1000) / 1000;

const PC_ADV_BOLD = 0.644;
const PC_CITY_SIZE = 4.25;
const PC_MAX_LEFT_LINES = 4;

const rawFit = (left: string, right: string, adv = PC_ADV, size = PC_TEXT) =>
  left ? (PC_CONTENT_W - (right ? right.length * PC_ADV * PC_TEXT + PC_COLUMN_GAP : 0)) / (left.length * adv * size) : 1;

export type Cell = { ratio: number; wrap: boolean };

const full: Cell = { ratio: 1, wrap: false };
const shrinkCell = (r: number): Cell =>
  r >= 1 ? full : { ratio: floor3(Math.max(PC_MIN_RATIO, r)), wrap: r < PC_MIN_RATIO };
const wrapCell = (r: number): Cell => (r >= PC_WRAP_MIN_RAW ? { ratio: 1, wrap: true } : { ratio: PC_MIN_RATIO, wrap: true });

export function fitBand(
  city: string,
  date: string,
  venue: string,
  doors: string,
  address: string,
): { city: Cell; venue: Cell; address: Cell } {
  const cityCell = shrinkCell(rawFit(city, date, PC_ADV_BOLD, PC_CITY_SIZE));
  const budget = PC_MAX_LEFT_LINES - 3 - (cityCell.wrap ? 1 : 0);
  const cells: { key: "venue" | "address"; raw: number }[] = [
    { key: "venue", raw: rawFit(venue, doors) },
    { key: "address", raw: rawFit(address, "") },
  ];
  const out: { venue: Cell; address: Cell } = { venue: full, address: full };
  cells
    .filter((c) => c.raw < 1)
    .sort((x, y) => x.raw - y.raw)
    .forEach((c, i) => {
      out[c.key] = i < budget ? wrapCell(c.raw) : shrinkCell(c.raw);
    });
  return { city: cityCell, ...out };
}

export const PC_QR_CAPTION_SIZE = 1.568;

export const POSTER_CLEAN_CSS = `
.pc { --pc-text: ${PC_TEXT}cqw; --wall: #C4C4C5; --ink: #0F1E33; --slate: #3F4E60; --band-text: #F2F4F7; --band-muted: #A8BED6; --accent: #7FA6D3;
  position: relative; width: 100%; container-type: inline-size; overflow: hidden; background: var(--wall); color: var(--ink);
  display: flex; flex-direction: column; font-family: var(--font-parkinsans), "Parkinsans", sans-serif; }
.pc * { box-sizing: border-box; margin: 0; }
.pc-top { position: absolute; top: 0; left: 0; right: 0; z-index: 2; padding: 4.5cqw 5.5cqw 0; }
.pc-lockup { display: block; height: calc(var(--pc-text) * 1.3273); width: auto; margin-left: -0.0229cqw; }
.pc-lockup text { font-family: var(--font-fira-sans), "Fira Sans", sans-serif; }
.pc-title { margin: 1.25cqw 0 0 -0.0535em; font-weight: 800; font-size: 6.979cqw; line-height: 0.88; letter-spacing: -0.02em; color: var(--ink); white-space: nowrap; }
.pc-sub { margin: 0.8cqw 0 0 -0.073em; white-space: nowrap; font-weight: 500; font-size: var(--pc-text); line-height: 1.35; color: var(--slate); }
.pc-photo { position: absolute; left: 0; top: -20.5cqw; width: 100cqw; height: auto; display: block; }
.pc-band { position: relative; z-index: 2; margin-top: auto; padding: 2.3cqw 5.5cqw 1.9cqw; background: var(--ink); color: var(--band-text); }
.pc-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: ${PC_COLUMN_GAP}cqw; align-items: baseline; }
.pc-row + .pc-row { margin-top: 0.4cqw; }
.pc-row + .pc-row + .pc-row { margin-top: 0; }
.pc-right { grid-column: 2; text-align: right; white-space: nowrap; margin-right: -0.0549em; font-weight: 500; font-size: var(--pc-text); line-height: calc(var(--pc-text) * 1.6); color: var(--band-muted); }
.pc-date { color: var(--band-text); }
.pc-city { margin-left: -0.0438em; font-weight: 800; font-size: 4.25cqw; line-height: 1; color: var(--band-text); white-space: nowrap; }
.pc-venue { margin-left: -0.0206em; font-weight: 500; font-size: var(--pc-text); line-height: calc(var(--pc-text) * 1.6); white-space: nowrap; color: var(--band-text); }
.pc-address { margin-left: -0.0428em; font-weight: 500; font-size: var(--pc-text); line-height: calc(var(--pc-text) * 1.6); color: var(--band-muted); }
.pc-wrap { white-space: normal; }
.pc-city.pc-wrap { line-height: 1.1; text-wrap: balance; }
.pc-venue, .pc-address { text-wrap: balance; }
.pc-qr { position: absolute; right: 5.5cqw; bottom: 100%; display: grid; width: ${PC_QR_W}cqw; padding: 0.98cqw ${PC_QR_PAD_X}cqw ${(4 * PC_QR_MODULE + 0.72).toFixed(2)}cqw; background: #fff; border-radius: 0.6cqw 0.6cqw 0 0; }
.pc-qr-img { display: block; width: 100%; aspect-ratio: 1; }
.pc-qr-tag { margin-top: ${(PC_QR_PAD_X - 0.44).toFixed(2)}cqw; text-align: center; font-weight: 700; font-size: ${PC_QR_CAPTION_SIZE}cqw; line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-qr-tag + .pc-qr-cap { margin-top: 0; }
.pc-qr-cap { margin-top: -${(3 * PC_QR_MODULE).toFixed(2)}cqw; text-align: center; font-weight: 500; font-size: ${PC_QR_CAPTION_SIZE}cqw; line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-chip { display: inline-block; line-height: 1; padding: 0 1.2cqw; border-radius: 0.8cqw; background: rgba(255,255,255,0.10); border: 0.15cqw dashed rgba(255,255,255,0.45); color: inherit; }
.pc-city .pc-chip { margin-left: 0.0438em; }
.pc-venue .pc-chip { margin-left: 0.0206em; }
.pc-address .pc-chip { margin-left: 0.0428em; }
`;
