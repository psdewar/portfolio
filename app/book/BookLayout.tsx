import type { ReactNode } from "react";
import LatestSingles from "../components/LatestSingles";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import StorySection from "../components/StorySection";
import VideoRow, { type RowClip } from "../components/VideoRow";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";
import PosterPanel from "./PosterPanel";

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft to be a full-time artist, and I'm touring North America with From The Ground Up, an hour of uplifting hip-hop for all ages. In 2026, I did 29 shows in 24 cities, including public schools, coffee shops, community centers, libraries and living rooms. I bring my own equipment, need under half an hour to set up, and stay afterward to connect and take photos.";

const CAPTIONS: Record<string, string> = {
  "concert-where-i-wanna-be": "Hemingway, SC",
  "concert-fulton-md": "Fulton, MD",
  "concert-so-gone-mexico": "Tulum, Mexico · Guest appearance",
  "concert-ftgu-intro": "Lyle, WA · Guest appearance",
};

// `form` must carry id="confirm-form". Phones stack poster, form, then the rest; desktop pins the poster right.
export default function BookLayout({
  scrollLabel,
  poster,
  form,
  bio = false,
  story = false,
}: {
  scrollLabel: string;
  poster: ReactNode;
  form: ReactNode;
  bio?: boolean;
  story?: boolean;
}) {
  const clips: RowClip[] = ENERGY_VIDEO_IDS.flatMap((id) => {
    const m = getVideoMetadata(id);
    if (!m) return [];
    const caption = CAPTIONS[id] ?? "";
    if (m.srcLandscape && m.thumbnailLandscape)
      return [{ id, src: m.srcLandscape, poster: m.thumbnailLandscape, title: m.title, caption, landscape: true }];
    return [{ id, src: m.src, poster: m.thumbnail ?? "", title: m.title, caption }];
  });
  clips.sort((a, b) => Number(!!b.landscape) - Number(!!a.landscape));
  return (
    <div
      className="flex flex-col gap-10 split:flex-row-reverse split:items-start split:gap-12"
      style={{ fontFamily: "var(--font-parkinsans), var(--font-instrument), sans-serif" }}
    >
      <PosterPanel>{poster}</PosterPanel>
      <div className="flex min-w-0 flex-col gap-10 split:w-[min(36rem,52%)] split:flex-none split:pb-[max(2rem,var(--player-h,0px))]">
        {form}
        <VideoRow clips={clips} />
        {bio && <p className="text-base leading-relaxed text-neutral-700 dark:text-neutral-300">{BIO}</p>}
        <StopsWall />
        <div id="singles">
          <LatestSingles />
        </div>
        {story && <StorySection />}
      </div>
      <ScrollToTarget
        targetId="confirm-form"
        label={scrollLabel}
        hideWhileVisible={["confirm-form", "singles"]}
      />
    </div>
  );
}
