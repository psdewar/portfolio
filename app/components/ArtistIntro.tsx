import LatestSingles from "./LatestSingles";
import StorySection from "./StorySection";
import StopsWall from "./StopsWall";
import EnergyVideos from "./EnergyVideos";
import WideClip from "./WideClip";
import { FUND_END } from "./feedEnds";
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
              <EnergyVideos videoIds={ids} expandOnPlay bleed end={FUND_END} />
            </div>
            <div className="hidden lg:block">
              <div className="mb-3">
                <WideClip id={wide.id} expand end={FUND_END} src={wide.meta.srcLandscape!} poster={wide.meta.thumbnailLandscape!} title={wide.meta.title} />
              </div>
              <EnergyVideos videoIds={ids.filter((id) => id !== wide.id)} expandOnPlay bleed end={FUND_END} />
            </div>
          </>
        ) : (
          <EnergyVideos videoIds={ids} expandOnPlay bleed end={FUND_END} />
        )}
      </section>

      <LatestSingles />
      <StorySection />
      {tourStops && <StopsWall />}
    </>
  );
}
