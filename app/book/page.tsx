import type { Metadata } from "next";
import Image from "next/image";
import { getBookingCities, STATED_CITIES, STATED_SHOWS } from "./cities";
import RequestForm from "./RequestForm";
import CityWall from "./CityWall";
import EnergyVideos from "../components/EnergyVideos";
import ShowGrid from "./ShowGrid";
import SingleCard from "../host/[slug]/SingleCard";
import { getFeaturedGalleryItems, type GalleryItem } from "../api/shared/moments";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to request a date.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

const BRING = [
  "My own sound system, or I plug into yours",
  "30-minute setup",
  "W-9 and performance agreement",
  "Time after the show for photos",
];

const NEED = "I need a power outlet near the stage, and a staff member in the room for student shows.";

const parkinsans = { fontFamily: "var(--font-parkinsans), sans-serif" };

const ENERGY_BY_CITY: Record<string, string> = {
  "Fulton, MD": "concert-fulton-md",
  "Hemingway, SC": "concert-where-i-wanna-be",
};

function energyItem(id: string): GalleryItem | null {
  const meta = getVideoMetadata(id);
  return meta ? { key: `energy:${id}`, src: meta.thumbnail, video: meta.src } : null;
}

const H2 = "mb-4 text-2xl font-bold text-gray-900 dark:text-white";
const ACCENT = "text-blue-600 dark:text-blue-400";

export default async function BookPage() {
  const { shows, cities, labels } = await getBookingCities();
  const moments = await getFeaturedGalleryItems().catch(() => []);
  const wall = cities.map((name) => {
    const label = labels[name];
    const energy = ENERGY_BY_CITY[label] ? energyItem(ENERGY_BY_CITY[label]) : null;
    const own = moments.filter((m) => m.city === label);
    return { name, items: energy ? [energy, ...own] : own };
  });
  const showCities = shows === STATED_SHOWS && cities.length === STATED_CITIES;

  return (
    <div className="bg-white text-gray-900 dark:bg-gray-900 dark:text-white" style={parkinsans}>
      <section className="mx-auto grid max-w-6xl gap-8 px-5 pb-2 pt-6 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 lg:pt-10">
        <div className="relative h-[48svh] min-h-[280px] overflow-hidden rounded-[var(--btn-r)] lg:h-[min(62svh,560px)]">
          <Image
            src="/images/home/new-era-1.jpg"
            alt="Peyt Spencer seated on a couch"
            fill
            priority
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="object-cover object-[50%_70%]"
          />
        </div>
        <div className="flex flex-col justify-center">
          <div className="leading-[0.88]">
            <div className={`text-[clamp(1.4rem,3.4vw,2.6rem)] font-bold uppercase tracking-[0.06em] ${ACCENT}`}>
              From The
            </div>
            <div className="mt-1 text-[clamp(3.6rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Ground
            </div>
            <div className="text-[clamp(3.6rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Up
            </div>
          </div>
          <p className="mt-4 text-lg text-gray-600 dark:text-gray-300">by Peyt Spencer</p>
          <p className="mt-1 text-xl font-semibold">
            An hour of uplifting hip-hop for all ages.
          </p>
          <div className="mt-6">
            <a
              href="#request"
              className="inline-flex min-h-11 items-center rounded-[var(--btn-r)] bg-blue-600 px-6 font-semibold text-white hover:bg-blue-700"
            >
              Book a show
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 sm:px-10">
        <section className="py-10">
          <p className="max-w-[62ch] text-lg leading-relaxed text-gray-700 dark:text-gray-300">
            I&apos;m a rapper from Bellevue, Washington. In August 2026 I left my software
            engineering job at Microsoft to be a full-time artist, and I&apos;m touring North
            America with From The Ground Up, an hour of uplifting hip-hop for all ages. In 2026 I
            did 29 shows in 24 cities, including public schools, coffee shops, community centers,
            libraries and living rooms. I bring my own equipment, need under half an hour to set
            up, and stay afterward to connect and take photos.
          </p>
        </section>
      </div>

      {showCities && (
        <section className="mx-auto max-w-6xl px-5 py-8 sm:px-10" aria-labelledby="cities">
          <h2 id="cities" className="mb-4 text-2xl font-bold">
            Stops
          </h2>
          <CityWall cities={wall} />
        </section>
      )}

      <section className="mx-auto max-w-6xl px-5 py-8 sm:px-10" aria-labelledby="watch">
        <h2 id="watch" className={H2}>
          Watch the show
        </h2>
        <div className="lg:hidden">
          <EnergyVideos videoIds={ENERGY_VIDEO_IDS} />
        </div>
        <div className="hidden lg:block">
          <ShowGrid featuredId={ENERGY_VIDEO_IDS[0]} restIds={ENERGY_VIDEO_IDS.slice(1)} />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-8 sm:px-10" aria-labelledby="singles">
        <h2 id="singles" className={H2}>
          My latest singles
        </h2>
        <div className="max-w-xl">
          <SingleCard />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-8 sm:px-10" aria-labelledby="bring">
        <h2 id="bring" className={H2}>
          I bring
        </h2>
        <div className="max-w-xl text-lg text-gray-700 dark:text-gray-300">
          <ul className="space-y-1.5">
            {BRING.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="mt-3">{NEED}</p>
        </div>
      </section>

      <RequestForm itemLimit={BRING.length} />
    </div>
  );
}
