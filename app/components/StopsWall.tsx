import { SECTION_LABEL } from "./section-label";
import CityWall from "./CityWall";
import { getBookingCities, STATED_SHOWS } from "./cities";
import { getFeaturedGalleryItems } from "../api/shared/moments";

// The only linked cities: "all" opens every featured photo, a key opens just that one.
const LINKED: Record<string, "all" | string> = {
  "Bellevue, WA": "all",
  "Lakewood, CA": "all",
  "Hemingway, SC": "drops/36778fa02fdfccd56a5fb400dea3d5378759312844431f09a19491aa577f1a52-1795106029000.jpg",
};

export default async function StopsWall() {
  const { cities, labels } = await getBookingCities();
  const moments = await getFeaturedGalleryItems().catch(() => []);
  const wall = cities.map((name) => {
    const label = labels[name];
    const pick = LINKED[label];
    const own = pick ? moments.filter((m) => m.city === label && (pick === "all" || m.key === pick)) : [];
    return { name, items: own };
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
