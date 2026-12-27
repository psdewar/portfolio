const WIDE = [1200, 630] as const;

// The pixel size of each file in public/og.
const SIZES = {
  book: [900, 1068],
  home: [900, 1080],
  learn: WIDE,
  listen: [900, 900],
  live: [900, 1030],
  moments: WIDE,
  rsvp: WIDE,
  shop: WIDE,
  sign: [1290, 900],
  support: [900, 911],
} as const;

export const shareImage = (name: keyof typeof SIZES, alt: string) => ({
  url: `https://peytspencer.com/og/${name}.jpg`,
  width: SIZES[name][0],
  height: SIZES[name][1],
  alt,
});
