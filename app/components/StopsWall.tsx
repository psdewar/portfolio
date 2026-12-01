import { SECTION_LABEL } from "./section-label";
import CityWall from "./CityWall";
import { getBookingCities, STATED_SHOWS } from "./cities";
import { getFeaturedGalleryItems } from "../api/shared/moments";

// The only linked cities, each opening one photo by key.
const LINKED: Record<string, string> = {
  "Bellevue, WA": "drops/1780296539925-IMG_8595.jpeg",
  "Lakewood, CA": "drops/4474fb5d163736ef045e92d8f3eafa5e9ca27ba9e24adabe7828015321015773-1792895932000.jpeg",
  "Hemingway, SC": "drops/36778fa02fdfccd56a5fb400dea3d5378759312844431f09a19491aa577f1a52-1795106029000.jpg",
};

export default async function StopsWall() {
  const { cities, labels } = await getBookingCities();
  const moments = await getFeaturedGalleryItems().catch(() => []);
  const wall = cities.map((name) => {
    const label = labels[name];
    const pick = LINKED[label];
    const own = pick ? moments.filter((m) => m.city === label && m.key === pick) : [];
    return { name, label, items: own };
  });
  return (
    <section>
      <h3 className={SECTION_LABEL}>
        Tour stops · {STATED_SHOWS} concerts
      </h3>
      <CityWall cities={wall} />
    </section>
  );
}
