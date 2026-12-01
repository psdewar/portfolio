import CityWall, { type Thumb } from "./CityWall";
import type { Crop } from "../moments/MomentsGallery";
import { getBookingCities } from "./cities";
import { getFeaturedGalleryItems } from "../api/shared/moments";

// The only linked cities, each opening one photo by key. thumb is the focal point (percent of the source) and zoom for the small square.
const LINKED: Record<string, { key: string; thumb: Thumb; crop?: Crop }> = {
  "Bellevue, WA": { key: "drops/1780296539925-IMG_8595.jpeg",
    thumb: { x: "56%", y: "65%", zoom: 1.7 },
    crop: { x: 19, y: 24, w: 76, h: 76 },
  },
  "Lakewood, CA": {
    key: "drops/4474fb5d163736ef045e92d8f3eafa5e9ca27ba9e24adabe7828015321015773-1792895932000.jpeg",
    thumb: { x: "49%", y: "68%", zoom: 1.75 },
    crop: { x: 17.5, y: 35, w: 64, h: 64 },
  },
  "Woodinville, WA": {
    key: "drops/6adc6cbbb62ce8fb4984f4a98fc76ab1cc7735aa35d48b2a295f5004f4a208fe-1786938660000.jpeg",
    thumb: { x: "63%", y: "56%", zoom: 1.7 },
  },
  "Hemingway, SC": {
    key: "drops/36778fa02fdfccd56a5fb400dea3d5378759312844431f09a19491aa577f1a52-1795106029000.jpg",
    thumb: { x: "51%", y: "57%", zoom: 1.6 },
  },
};

export default async function StopsWall() {
  const { shows, cities, labels, dates } = await getBookingCities();
  const moments = await getFeaturedGalleryItems().catch(() => []);
  const wall = cities.map((name) => {
    const label = labels[name];
    const pick = LINKED[label];
    const own = pick ? moments.filter((m) => m.city === label && m.key === pick.key) : [];
    return { name, date: dates[name], thumb: pick?.thumb, crop: pick?.crop, items: own };
  });
  return (
    <section>
      <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-white">
        Tour stops
        <span className="text-neutral-500 dark:text-neutral-400"> · {shows} concerts, {cities.length} cities</span>
      </h3>
      <CityWall cities={wall} />
    </section>
  );
}
