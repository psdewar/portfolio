import type { ReactNode } from "react";
import Image from "next/image";
import EnergyVideos from "../components/EnergyVideos";
import LatestSingles from "../components/LatestSingles";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import StorySection from "../components/StorySection";
import WideClip from "../components/WideClip";
import { SECTION_LABEL } from "../components/section-label";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";

export const BRING = [
  "My own sound system, or I plug into yours",
  "30-minute setup",
  "W-9 and performance agreement",
  "Time after the show for photos",
];

const NEED = "I need a power outlet near the stage, and a staff member in the room for student shows.";

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft to be a full-time artist, and I'm touring North America with From The Ground Up, an hour of uplifting hip-hop for all ages. In 2026, I did 29 shows in 24 cities, including public schools, coffee shops, community centers, libraries and living rooms. I bring my own equipment, need under half an hour to set up, and stay afterward to connect and take photos.";

// `pair` is the poster and form; its form side must carry id="confirm-form".
export default function BookLayout({
  cta,
  scrollLabel,
  pair,
  bio = false,
  story = false,
}: {
  cta: string;
  scrollLabel: string;
  pair: ReactNode;
  bio?: boolean;
  story?: boolean;
}) {
  const wide = getVideoMetadata("concert-where-i-wanna-be");
  const clipIds = ENERGY_VIDEO_IDS.filter((id) => !getVideoMetadata(id)?.srcLandscape);
  return (
    <div
      className="flex flex-col gap-10"
      style={{ fontFamily: "var(--font-parkinsans), var(--font-instrument), sans-serif" }}
    >
      <section className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-stretch lg:gap-12">
        <div className="relative -mx-5 h-[40svh] min-h-[240px] overflow-hidden sm:mx-0 sm:rounded-lg lg:h-auto lg:min-h-[420px]">
          <Image
            src="/images/home/new-era-1.jpg"
            alt="Peyt Spencer seated on a couch"
            fill
            priority
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="object-cover object-[50%_60%]"
          />
        </div>
        <div className="flex flex-col justify-center">
          <div className="leading-[0.88]">
            <div className="text-[clamp(1.4rem,3.4vw,2.6rem)] font-bold uppercase tracking-[0.06em] text-blue-600 dark:text-blue-400">
              From The
            </div>
            <div className="mt-1 text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Ground
            </div>
            <div className="text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Up
            </div>
          </div>
          <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300">by Peyt Spencer</p>
          <p className="mt-1 text-xl font-semibold">An hour of uplifting hip-hop for all ages.</p>
          <a
            href="#confirm-form"
            className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-[var(--btn-r)] bg-blue-600 px-6 font-semibold text-white hover:bg-blue-700 sm:w-auto sm:self-start"
          >
            {cta}
          </a>
        </div>
      </section>

      {wide?.srcLandscape && wide.thumbnailLandscape && (
        <div className="-mx-5 sm:mx-0">
          <WideClip src={wide.srcLandscape} poster={wide.thumbnailLandscape} title={wide.title} />
        </div>
      )}

      {pair}

      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-10">
        {bio && (
          <p className="text-base leading-relaxed text-neutral-700 dark:text-neutral-300">{BIO}</p>
        )}
      </div>
      <section className="-mx-5 w-auto max-w-[960px] sm:mx-auto sm:w-full">
        <EnergyVideos videoIds={clipIds} inset={20} />
      </section>
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-10">
        <StopsWall />
        <section>
          <h3 className={SECTION_LABEL}>I bring</h3>
          <ul className="space-y-1.5 text-base text-neutral-700 dark:text-neutral-300">
            {BRING.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="mt-3 text-base text-neutral-700 dark:text-neutral-300">{NEED}</p>
        </section>
        <div id="singles">
          <LatestSingles />
        </div>
        {story && <StorySection />}
      </div>
      <ScrollToTarget
        targetId="confirm-form"
        label={scrollLabel}
        hideWhileVisible={["confirm-form", "singles"]}
      />
    </div>
  );
}
