import SingleCard from "../host/[slug]/SingleCard";
import StoryReadMore from "./StoryReadMore";
import StopsWall from "./StopsWall";
import { getTourCounts } from "../lib/shows";
import EnergyVideos from "./EnergyVideos";
import { ENERGY_VIDEO_IDS, type VideoId } from "../lib/videos.config";
import { storyParagraphs } from "../data/story";

export default async function ArtistIntro({
  tourStops = true,
  skipVideoIds = [],
}: {
  tourStops?: boolean;
  skipVideoIds?: VideoId[];
}) {
  const paragraphs = storyParagraphs(await getTourCounts());

  return (
    <>
      <section>
        <EnergyVideos title="My Energy" videoIds={ENERGY_VIDEO_IDS.filter((id) => !skipVideoIds.includes(id))} />
      </section>

      <section>
        <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">
          My latest singles
        </h3>
        <SingleCard />
      </section>

      <section>
        <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">My story</h3>
        <div className="space-y-4 text-base leading-relaxed text-neutral-700 dark:text-neutral-300 max-w-prose">
          <StoryReadMore paragraphs={paragraphs} />
        </div>
      </section>

      {tourStops && <StopsWall />}
    </>
  );
}
