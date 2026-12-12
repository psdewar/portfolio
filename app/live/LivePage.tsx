import LiveClient from "./LiveClient";
import {
  getShows,
  getTourConcertCount,
  getTourCityCount,
  isShowUpcoming,
  listableShows,
  needsHostLocation,
  orderedShowsToTimelineEvents,
} from "../lib/shows";
import { getNextStream, getStreamStatus, type StreamPath } from "../lib/live";

export default async function LivePage({ path }: { path: StreamPath }) {
  const [initialStatus, nextStream, shows] = await Promise.all([
    getStreamStatus(path),
    getNextStream(),
    getShows(),
  ]);

  const listableUpcomingShows = listableShows(shows)
    .filter(isShowUpcoming)
    .filter((s) => !needsHostLocation(s));
  const firstLeg = listableUpcomingShows[0]?.leg;
  const upcomingShows = firstLeg
    ? listableUpcomingShows.filter((s) => s.leg === firstLeg)
    : listableUpcomingShows.slice(0, 3);

  const concertCount = getTourConcertCount(shows);
  const cityCount = getTourCityCount(shows);

  return (
    <LiveClient
      path={path}
      initialStatus={initialStatus}
      nextStream={nextStream}
      upcomingShows={orderedShowsToTimelineEvents(upcomingShows)}
      concertCount={concertCount}
      cityCount={cityCount}
      tripLeg={firstLeg}
    />
  );
}
