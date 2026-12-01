import type { ReactNode } from "react";
import SingleCard from "../book/[slug]/SingleCard";
import StoryReadMore from "./StoryReadMore";
import StopsWall from "./StopsWall";
import { getTourCounts } from "../lib/shows";
import EnergyVideos from "./EnergyVideos";
import WideClip from "./WideClip";
import { ENERGY_VIDEO_IDS, getVideoMetadata, type VideoId } from "../lib/videos.config";
import { storyParagraphs } from "../data/story";

export default async function ArtistIntro({
  tourStops = true,
  skipVideoIds = [],
  story = true,
  singlesLast = false,
  after,
}: {
  tourStops?: boolean;
  skipVideoIds?: VideoId[];
  story?: boolean;
  // Moves the singles to the end; `after` renders between the tour stops and the singles.
  singlesLast?: boolean;
  after?: ReactNode;
}) {
  const singles = (
    <section>
      <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">My latest singles</h3>
      <SingleCard />
    </section>
  );
  const paragraphs = storyParagraphs(await getTourCounts());
  const ids = ENERGY_VIDEO_IDS.filter((id) => !skipVideoIds.includes(id));
  const wide = ids.map((id) => ({ id, meta: getVideoMetadata(id) })).find((c) => c.meta?.srcLandscape && c.meta.thumbnailLandscape);

  return (
    <>
      <section>
        {wide?.meta ? (
          <>
            <div className="lg:hidden">
              <EnergyVideos title="My Energy" videoIds={ids} />
            </div>
            <div className="hidden lg:block">
              <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">My Energy</h3>
              <div className="mb-3">
                <WideClip src={wide.meta.srcLandscape!} poster={wide.meta.thumbnailLandscape!} title={wide.meta.title} />
              </div>
              <EnergyVideos videoIds={ids.filter((id) => id !== wide.id)} />
            </div>
          </>
        ) : (
          <EnergyVideos title="My Energy" videoIds={ids} />
        )}
      </section>

      {!singlesLast && singles}

      {story && (
        <section>
          <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">My story</h3>
          <div className="space-y-4 text-base leading-relaxed text-neutral-700 dark:text-neutral-300 max-w-prose">
            <StoryReadMore paragraphs={paragraphs} />
          </div>
        </section>
      )}

      {tourStops && <StopsWall />}
      {after}
      {singlesLast && singles}
    </>
  );
}
