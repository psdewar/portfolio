// SF-style play/pause glyphs: bare white, rounded corners. Native iOS video is 32x36; singles use 20x22.
type GlyphProps = { width?: number; height?: number };

export const PlayGlyph = ({ width = 20, height = 22 }: GlyphProps) => (
  <svg width={width} height={height} viewBox="0 0 32 36" aria-hidden fill="#fff" stroke="#fff" strokeWidth="6" strokeLinejoin="round">
    <path d="M3 3 L29 18 L3 33 Z" />
  </svg>
);

export const PauseGlyph = ({ width = 20, height = 22 }: GlyphProps) => (
  <svg width={width} height={height} viewBox="0 0 32 36" aria-hidden fill="#fff">
    <rect x="3" y="2" width="9" height="32" rx="3" />
    <rect x="20" y="2" width="9" height="32" rx="3" />
  </svg>
);
