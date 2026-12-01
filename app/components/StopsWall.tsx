import CityWall from "./CityWall";
import { getBookingCities, STATED_CITIES, STATED_SHOWS } from "./cities";
import { getFeaturedGalleryItems, type GalleryItem } from "../api/shared/moments";
import { getVideoMetadata } from "../lib/videos.config";

const ENERGY_BY_CITY: Record<string, string> = {
  "Fulton, MD": "concert-fulton-md",
  "Hemingway, SC": "concert-where-i-wanna-be",
};

function energyItem(id: string): GalleryItem | null {
  const meta = getVideoMetadata(id);
  return meta ? { key: `energy:${id}`, src: meta.thumbnail, video: meta.src } : null;
}

export default async function StopsWall() {
  const { shows, cities, labels } = await getBookingCities();
  if (shows !== STATED_SHOWS || cities.length !== STATED_CITIES) return null;
  const moments = await getFeaturedGalleryItems().catch(() => []);
  const wall = cities.map((name) => {
    const label = labels[name];
    const energy = ENERGY_BY_CITY[label] ? energyItem(ENERGY_BY_CITY[label]) : null;
    const own = moments.filter((m) => m.city === label);
    return { name, items: energy ? [energy, ...own] : own };
  });
  return (
    <section>
      <h3 className="text-xs text-neutral-400 uppercase tracking-wider mb-2">
        Tour stops · {STATED_SHOWS} concerts
      </h3>
      <CityWall cities={wall} />
    </section>
  );
}
