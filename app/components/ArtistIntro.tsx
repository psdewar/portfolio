import LatestSingles from "./LatestSingles";
import StorySection from "./StorySection";
import StopsWall from "./StopsWall";
import EnergyVideos from "./EnergyVideos";
import WideClip from "./WideClip";
import { ENERGY_VIDEO_IDS, getVideoMetadata, type VideoId } from "../lib/videos.config";

export default async function ArtistIntro({
  tourStops = true,
  skipVideoIds = [],
}: {
  tourStops?: boolean;
  skipVideoIds?: VideoId[];
}) {
  const ids = ENERGY_VIDEO_IDS.filter((id) => !skipVideoIds.includes(id));
  const wide = ids
    .map((id) => ({ id, meta: getVideoMetadata(id) }))
    .find((c) => c.meta?.srcLandscape && c.meta.thumbnailLandscape);

  return (
    <>
      <section>
        {wide?.meta ? (
          <>
            <div className="lg:hidden">
              <EnergyVideos title="My Energy" videoIds={ids} />
            </div>
            <div className="hidden lg:block">
              <div className="mb-3">
                <WideClip src={wide.meta.srcLandscape!} poster={wide.meta.thumbnailLandscape!} title={wide.meta.title} />
              </div>
              <EnergyVideos title="My Energy" videoIds={ids.filter((id) => id !== wide.id)} />
            </div>
          </>
        ) : (
          <EnergyVideos title="My Energy" videoIds={ids} />
        )}
      </section>

      <LatestSingles />
      <StorySection />
      {tourStops && <StopsWall />}
    </>
  );
}
