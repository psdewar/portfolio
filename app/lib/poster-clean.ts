export const FTGU_SUBTITLE =
  "My path of growth and the principles that connect us, an all-ages rap concert by Peyt Spencer";

export const POSTER_CLEAN_CSS = `
.pc { --wall: #C4C4C5; --ink: #0F1E33; --slate: #3F4E60; --band-text: #F2F4F7; --band-muted: #9FB2C8; --accent: #7FA6D3;
  position: relative; width: 100%; container-type: inline-size; overflow: hidden; background: var(--wall); color: var(--ink);
  display: flex; flex-direction: column; font-family: var(--font-parkinsans), "Parkinsans", sans-serif; }
.pc * { box-sizing: border-box; margin: 0; }
.pc-top { position: absolute; top: 0; left: 0; right: 0; z-index: 2; padding: 4.5cqw 5.5cqw 0; }
.pc-lockup { display: block; height: 3.6cqw; width: auto; margin-left: -0.027cqw; }
.pc-lockup text { font-family: var(--font-fira-sans), "Fira Sans", sans-serif; }
.pc-title { margin: 2.62cqw 0 0 -0.0535em; font-weight: 800; font-size: 8.25cqw; line-height: 0.88; letter-spacing: -0.02em; color: var(--ink); white-space: nowrap; }
.pc-sub { margin: 2.35cqw 0 0 -0.073em; max-width: 40.5cqw; font-weight: 500; font-size: 3cqw; line-height: 1.35; color: var(--slate); }
.pc-photo { position: absolute; left: 0; top: -20.5cqw; width: 100cqw; height: auto; display: block; }
.pc-band { position: relative; z-index: 2; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 4cqw; row-gap: 0.8cqw; align-items: start; margin-top: auto; padding: 2.3cqw 5.5cqw; background: var(--ink); color: var(--band-text); }
.pc-city { grid-column: 1; grid-row: 1; align-self: baseline; margin-left: -0.0438em; font-weight: 800; font-size: 5cqw; line-height: 1; color: var(--band-text); white-space: nowrap; }
.pc-venue { grid-column: 1; grid-row: 2; align-self: last baseline; text-wrap: balance; margin: 0 0 0 -0.0206em; font-weight: 500; font-size: 2.7cqw; line-height: 1.3; color: var(--band-text); }
.pc-address { grid-column: 1; grid-row: 3; align-self: last baseline; text-wrap: balance; margin: 0 0 0 -0.0428em; font-weight: 500; font-size: 2.7cqw; line-height: 1.3; color: var(--band-text); }
.pc-when { grid-column: 2; grid-row: 1; justify-self: end; text-align: right; white-space: nowrap; }
.pc-date { grid-column: 2; grid-row: 1; align-self: baseline; justify-self: end; white-space: nowrap; }
.pc-date { font-weight: 500; font-size: 2.7cqw; line-height: 1.3; color: var(--band-text); }
.pc-doors { grid-column: 2; grid-row: 2; align-self: last baseline; justify-self: end; white-space: nowrap; margin-right: -0.0549em; font-weight: 500; font-size: 2.7cqw; line-height: 1.3; color: var(--band-text); }
.pc-tags { grid-column: 2; grid-row: 3; align-self: last baseline; justify-self: end; margin-right: -0.0549em; font-weight: 500; font-size: 2.7cqw; line-height: 1.3; color: var(--band-text); white-space: nowrap; }
.pc-qr { position: absolute; right: 5.5cqw; bottom: 100%; display: flex; flex-direction: column; align-items: center; padding: 1cqw; background: #fff; border-radius: 0.6cqw 0.6cqw 0 0; }
.pc-qr-img { display: block; width: 13cqw; height: 13cqw; }
.pc-qr-cap { margin-top: 0.6cqw; font-weight: 500; font-size: 1.8cqw; line-height: 1.2; color: var(--ink); white-space: nowrap; }
.pc-chip { display: inline-block; line-height: 1; padding: 0 1.2cqw; border-radius: 0.8cqw; background: rgba(255,255,255,0.10); border: 0.15cqw dashed rgba(255,255,255,0.45); color: var(--band-text); }
.pc-city .pc-chip { margin-left: 0.0438em; }
.pc-venue .pc-chip { margin-left: 0.0206em; }
.pc-address .pc-chip { margin-left: 0.0428em; }
`;
