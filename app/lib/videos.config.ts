import type { RowClip } from "../components/VideoRow";

// The plain blue behind a whole-frame clip, and behind the feed's choice and final slides.
export const BLUE_FILL = "linear-gradient(#16305c, #070d1c)";

export interface VideoMetadata {
  src: string;
  instagramUrl?: string;
  thumbnail?: string;
  srcLandscape?: string;
  thumbnailLandscape?: string;
  title?: string;
  byline?: string;
  description?: string;
  // CSS background behind a whole-frame clip, in place of the blurred poster.
  backdropFill?: string;
}

export const VIDEO_REGISTRY = {
  "exhibit-psd-live": {
    src: "https://assets.peytspencer.com/videos/exhibit-psd-live.mp4",
    title: "Exhibit PSD Live Performance",
    description: "Rocking the stage with my live band",
  },
  "boise-fund": {
    src: "https://assets.peytspencer.com/videos/boise-fund-60sec.mp4",
    title: "Flight to Boise Funding Campaign",
    description: "Opening for Mark Battles in Boise, Idaho",
  },
  "fund-next-single": {
    src: "https://assets.peytspencer.com/videos/fund-next-single-45sec.mp4",
    title: "Fund My Next Single",
    description: "Help fund my next Single",
  },
  "camp-oneness-true-happiness": {
    src: "https://assets.peytspencer.com/videos/camp-oneness-true-happiness.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/camp-oneness-true-happiness-poster.jpg",
    srcLandscape: "https://assets.peytspencer.com/videos/camp-oneness-true-happiness.mp4", // source is already 1920x1080
    thumbnailLandscape: "https://assets.peytspencer.com/videos/camp-oneness-true-happiness-poster.jpg",
    title: "True Happiness",
    byline: "feat. Camp Oneness Choir",
    description: "The Camp Oneness Choir performing True Happiness in Virginia",
  },

  "studio-true-happiness": {
    src: "https://assets.peytspencer.com/videos/studio-true-happiness-vertical-20261229-v3.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/studio-true-happiness-vertical-20261229-v2-poster.jpg",
    backdropFill: BLUE_FILL, // shown whole: burned-in captions must not be cropped
    title: "True Happiness",
  },
  "concert-where-i-wanna-be": {
    src: "https://assets.peytspencer.com/videos/concert-where-i-wanna-be.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/concert-where-i-wanna-be-poster.jpg",
    srcLandscape: "https://assets.peytspencer.com/videos/concert-where-i-wanna-be-wide.mp4",
    thumbnailLandscape: "https://assets.peytspencer.com/videos/concert-where-i-wanna-be-wide-poster.jpg",
    title: "Where I Wanna Be",
  },
  "concert-fulton-md": {
    src: "https://assets.peytspencer.com/videos/concert-fulton-md.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/concert-fulton-md-cover.jpg",
    title: "Bringing people together",
  },
  "concert-wife-calls": {
    src: "https://assets.peytspencer.com/videos/concert-wife-calls.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/concert-wife-calls-poster.jpg",
    title: "When your wife calls, you answer",
  },
  "concert-so-gone-mexico": {
    src: "https://assets.peytspencer.com/videos/concert-so-gone-mexico-30sec.mp4",
    thumbnail: "https://assets.peytspencer.com/videos/concert-so-gone-mexico-30sec-poster.jpg",
    title: "Celebrating life's milestones",
  },
  "concert-ftgu-intro": {
    src: "https://assets.peytspencer.com/videos/concert-ftgu-intro-2-15sec.mp4",
    thumbnail: "/images/covers/intro-video-cover.jpg",
    title: "Uplifting every generation",
  },
} as const;

export type VideoId = keyof typeof VIDEO_REGISTRY;

export function getVideoMetadata(videoId: string): VideoMetadata | null {
  return VIDEO_REGISTRY[videoId as VideoId] || null;
}

export function isValidVideoId(videoId: string): videoId is VideoId {
  return videoId in VIDEO_REGISTRY;
}

export const LEG_INTRO_VIDEOS: Record<string, VideoId> = {
  dmv: "camp-oneness-true-happiness",
};

export const ENERGY_VIDEO_IDS: VideoId[] = [
  "concert-where-i-wanna-be",
  "concert-so-gone-mexico",
  "studio-true-happiness",
  "concert-fulton-md",
  "concert-wife-calls",
  "concert-ftgu-intro",
];

// Captions shown under the clips on /book and the fund pages. `<id>-title` is the bold line above.
export const VIDEO_CAPTIONS: Record<string, string> = {
  "concert-where-i-wanna-be": "Hemingway, SC",
  "concert-where-i-wanna-be-title": "Carvers Bay Early College & Career High School",
  "concert-fulton-md": "Fulton, MD · House party",
  "concert-wife-calls": "Woodinville, WA · Backyard",
  "concert-so-gone-mexico": "Tulum, Mexico · Wedding",
  "concert-ftgu-intro": "Lyle, WA · Youth retreat",
  "studio-true-happiness": "Stratford, Canada · Hip Hop Sessions",
  "studio-true-happiness-title": "True Happiness",
  "camp-oneness-true-happiness": "feat. Camp Oneness Choir",
  "camp-oneness-true-happiness-title": "True Happiness",
};

// Registry entry -> captioned Tile clip. Landscape when both landscape assets exist.
export function rowClipFor(id: string): RowClip | null {
  const m = getVideoMetadata(id);
  if (!m) return null;
  const caption = VIDEO_CAPTIONS[id] ?? "";
  if (m.srcLandscape && m.thumbnailLandscape)
    return { id, src: m.srcLandscape, poster: m.thumbnailLandscape, title: m.title, caption, captionTitle: VIDEO_CAPTIONS[`${id}-title`], landscape: true };
  return { id, src: m.src, poster: m.thumbnail ?? "", title: m.title, caption };
}

// Intro video on /rsvp (?intro=1 landings). Files live on the assets VPS in /var/www/assets/videos.
export const RSVP_INTRO = {
  id: "rsvp-intro",
  src: "https://assets.peytspencer.com/videos/rsvp-intro-v4.mp4",
  poster: "https://assets.peytspencer.com/videos/rsvp-intro-first-v4.jpg", // first video frame, shown before playback so there's no black flash
  captions: undefined as string | undefined, // optional .vtt URL (current cut has burned-in captions)
  aspect: "9 / 16",
  duration: 32, // seconds, shown on the /rsvp replay button; update with src
  ogSocal: "https://assets.peytspencer.com/videos/rsvp-intro-og-socal.jpg", // link-preview frame for ?intro=1&utm_campaign=socal texts (1080x1920)
};
