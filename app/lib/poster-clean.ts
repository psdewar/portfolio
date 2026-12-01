export const FTGU_SUBTITLE =
  "My path of growth and the principles that connect us, an all-ages rap concert by Peyt Spencer";

export const POSTER_CLEAN_CSS = `
.pc { --wall: #C4C4C5; --ink: #0F1E33; --slate: #3F4E60; --band-text: #F2F4F7; --band-muted: #9FB2C8; --accent: #7FA6D3;
  position: relative; width: 100%; container-type: inline-size; overflow: hidden; background: var(--wall); color: var(--ink);
  display: flex; flex-direction: column; font-family: var(--font-parkinsans), "Parkinsans", sans-serif; }
.pc * { box-sizing: border-box; margin: 0; }
.pc-top { position: absolute; top: 0; left: 0; right: 0; z-index: 2; padding: 5.5cqw 5.5cqw 0; }
.pc-lockup { display: block; height: 3.6cqw; width: auto; }
.pc-lockup text { font-family: var(--font-fira-sans), "Fira Sans", sans-serif; }
.pc-title { margin-top: 3cqw; font-weight: 800; font-size: 15.35cqw; line-height: 0.88; letter-spacing: -0.02em; color: var(--ink); white-space: nowrap; }
.pc-title span { display: block; }
.pc-sub { margin-top: 2.6cqw; max-width: 42cqw; font-weight: 500; font-size: 3.1cqw; line-height: 1.35; color: var(--slate); }
.pc-stage { position: relative; flex: 1 1 0; min-height: 0; }
.pc-photo { position: absolute; right: 0; top: 14cqw; bottom: 0; width: 50cqw; height: calc(100% - 14cqw); object-fit: cover; object-position: top; display: block;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 9cqw), linear-gradient(to right, transparent 0, #000 9cqw);
  -webkit-mask-composite: source-in;
  mask-image: linear-gradient(to bottom, transparent 0, #000 9cqw), linear-gradient(to right, transparent 0, #000 9cqw);
  mask-composite: intersect; }
.pc-band { position: relative; z-index: 2; display: flex; align-items: flex-end; gap: 4cqw; padding: 3.8cqw 5.5cqw; background: var(--ink); color: var(--band-text); }
.pc-info { flex: 1 1 0; min-width: 0; }
.pc-date { font-weight: 700; font-size: 3.4cqw; line-height: 1.25; }
.pc-doors { font-weight: 500; font-size: 3cqw; line-height: 1.25; color: var(--band-muted); }
.pc-city { margin-top: 2cqw; font-weight: 800; font-size: 6cqw; line-height: 1; }
.pc-venue { margin-top: 1.2cqw; font-weight: 500; font-size: 3.2cqw; line-height: 1.25; }
.pc-address { margin-top: 0.6cqw; font-weight: 500; font-size: 3cqw; line-height: 1.25; color: var(--band-muted); }
.pc-tags { margin-top: 2cqw; font-weight: 500; font-size: 2.8cqw; line-height: 1.25; color: var(--accent); white-space: nowrap; }
.pc-qr { flex: 0 0 auto; width: 17cqw; display: flex; flex-direction: column; align-items: flex-end; }
.pc-qr-tile { background: #fff; padding: 1.2cqw; width: 17cqw; height: 17cqw; }
.pc-qr-tile img { display: block; width: 100%; height: 100%; }
.pc-qr-cap { margin: 1cqw 0 0 -8cqw; font-weight: 500; font-size: 2.2cqw; line-height: 1.2; color: var(--band-muted); white-space: nowrap; }
.pc-chip { display: inline-block; line-height: 1.2; padding: 0.3cqw 1.2cqw; border-radius: 0.8cqw; background: rgba(255,255,255,0.10); border: 0.15cqw dashed rgba(255,255,255,0.45); color: rgba(242,244,247,0.85); }
`;
