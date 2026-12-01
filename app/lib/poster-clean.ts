export const FTGU_SUBTITLE =
  "An all-ages rap concert by software engineer Peyt Spencer";

const SUBTITLE_BREAK = FTGU_SUBTITLE.indexOf(" by ");
export const SUBTITLE_LINE_1 = FTGU_SUBTITLE.slice(0, SUBTITLE_BREAK);
export const SUBTITLE_LINE_2 = FTGU_SUBTITLE.slice(SUBTITLE_BREAK + 1);

export const PC_TEXT = 2.6;
const PC_CONTENT_W = 100 - 2 * 5.5;
const PC_COLUMN_GAP = 4;
const PC_CHAR_EM = 0.54;
const PC_MIN_RATIO = 0.8;

export function bandRatios(venue: string, address: string, rightTexts: string[]) {
  const rightW = Math.max(0, ...rightTexts.map((t) => t.length)) * PC_CHAR_EM * PC_TEXT;
  const avail = PC_CONTENT_W - rightW - PC_COLUMN_GAP;
  const fit = (t: string) =>
    t
      ? Math.max(PC_MIN_RATIO, Math.min(1, Math.floor((avail / (t.length * PC_CHAR_EM * PC_TEXT)) * 1000) / 1000))
      : 1;
  return { venue: fit(venue), address: fit(address) };
}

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
.pc-band { position: relative; z-index: 2; display: flow-root; margin-top: auto; padding: 2.3cqw 5.5cqw 1.9cqw; background: var(--ink); color: var(--band-text); }
.pc-date, .pc-doors, .pc-tags { float: right; clear: right; margin-left: 4cqw; text-align: right; white-space: nowrap; }
.pc-date { position: relative; top: 0.64cqw; height: 4.25cqw; margin-bottom: 0.4cqw; margin-right: -0.0549em; font-weight: 500; font-size: var(--pc-text); line-height: 4.25cqw; color: var(--band-text); }
.pc-doors, .pc-tags { min-height: calc(var(--pc-text) * 1.6); margin-right: -0.0549em; font-weight: 500; font-size: var(--pc-text); line-height: 1.6; color: var(--band-muted); }
.pc-city { margin-left: -0.0438em; font-weight: 800; font-size: 4.25cqw; line-height: 1; color: var(--band-text); white-space: nowrap; }
.pc-venue { margin: 0.4cqw 0 0 -0.0206em; font-weight: 500; font-size: var(--pc-text); line-height: calc(var(--pc-text) * 1.6); white-space: nowrap; color: var(--band-text); }
.pc-address { margin: 0 0 0 -0.0428em; font-weight: 500; font-size: var(--pc-text); line-height: calc(var(--pc-text) * 1.6); color: var(--band-muted); }
.pc-qr { position: absolute; right: 5.5cqw; bottom: 100%; display: grid; width: max-content; padding: 0 0.9cqw 1.4cqw; background: #fff; border-radius: 0.6cqw 0.6cqw 0 0; }
.pc-qr-img { display: block; width: 0; min-width: 100%; aspect-ratio: 1; }
.pc-qr-cap { margin-top: -1.36cqw; text-align: center; font-weight: 500; font-size: var(--pc-text); line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-chip { display: inline-block; line-height: 1; padding: 0 1.2cqw; border-radius: 0.8cqw; background: rgba(255,255,255,0.10); border: 0.15cqw dashed rgba(255,255,255,0.45); color: inherit; }
.pc-city .pc-chip { margin-left: 0.0438em; }
.pc-venue .pc-chip { margin-left: 0.0206em; }
.pc-address .pc-chip { margin-left: 0.0428em; }
`;
