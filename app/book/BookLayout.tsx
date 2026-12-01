import type { ReactNode } from "react";
import Image from "next/image";
import { Mrs_Saint_Delafield } from "next/font/google";
import LatestSingles from "../components/LatestSingles";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import StorySection from "../components/StorySection";
import VideoRow, { type RowClip } from "../components/VideoRow";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";
import PosterPanel from "./PosterPanel";

const script = Mrs_Saint_Delafield({ weight: "400", subsets: ["latin"], display: "swap" });

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft to be a full-time artist, and I'm touring North America with From The Ground Up, an hour of uplifting hip-hop for all ages. In 2026, I did 29 shows in 24 cities, including public schools, coffee shops, community centers, libraries and living rooms. I bring my own equipment, need under half an hour to set up, and stay afterward to connect and take photos.";

const CAPTIONS: Record<string, string> = {
  "concert-where-i-wanna-be": "Hemingway, SC",
  "concert-fulton-md": "Fulton, MD",
  "concert-so-gone-mexico": "Tulum, Mexico · Guest appearance",
  "concert-ftgu-intro": "Lyle, WA · Guest appearance",
};

// `form` must carry id="confirm-form". Phones stack poster, form, then the rest; desktop pins the poster right.
export default function BookLayout({
  scrollLabel,
  poster,
  form,
  bio = false,
  story = false,
}: {
  scrollLabel: string;
  poster: ReactNode;
  form: ReactNode;
  bio?: boolean;
  story?: boolean;
}) {
  const clips: RowClip[] = ENERGY_VIDEO_IDS.flatMap((id) => {
    const m = getVideoMetadata(id);
    if (!m) return [];
    const caption = CAPTIONS[id] ?? "";
    if (m.srcLandscape && m.thumbnailLandscape)
      return [{ id, src: m.srcLandscape, poster: m.thumbnailLandscape, title: m.title, caption, landscape: true }];
    return [{ id, src: m.src, poster: m.thumbnail ?? "", title: m.title, caption }];
  });
  clips.sort((a, b) => Number(!!b.landscape) - Number(!!a.landscape));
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
        <div className="flex flex-col items-start justify-center">
          <div className="leading-[0.88]">
            <div className="text-[clamp(1.4rem,3.4vw,2.6rem)] font-bold uppercase tracking-[0.06em] text-blue-600 dark:text-blue-400">
              From The
            </div>
            <div className="mt-1 text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Ground
            </div>
            <div className="flex items-baseline gap-[0.2em] whitespace-nowrap text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[clamp(4rem,8vw,9rem)]">
              Up
              <span
                className={`${script.className} text-[0.55em] font-normal normal-case tracking-normal text-blue-600 dark:text-blue-400`}
              >
                concert series
              </span>
            </div>
          </div>
          <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300">by Peyt Spencer</p>
          <a
            href="#confirm-form"
            className="mt-6 inline-flex min-h-11 items-center rounded-[var(--btn-r)] bg-blue-600 px-5 font-semibold text-white hover:bg-blue-700"
          >
            Book me for an hour
          </a>
        </div>
      </section>

      <div className="flex flex-col gap-10 split:flex-row-reverse split:items-start split:gap-12">
        <PosterPanel>{poster}</PosterPanel>
      <div className="flex min-w-0 flex-col gap-10 split:w-[min(36rem,52%)] split:flex-none split:pb-[max(2rem,var(--player-h,0px))]">
        {form}
        <VideoRow clips={clips} />
        {bio && <p className="text-base leading-relaxed text-neutral-700 dark:text-neutral-300">{BIO}</p>}
        <StopsWall />
        <div id="singles">
          <LatestSingles />
        </div>
        {story && <StorySection />}
      </div>
      </div>
      <ScrollToTarget
        targetId="confirm-form"
        label={scrollLabel}
        hideWhileVisible={["confirm-form", "singles"]}
      />
    </div>
  );
}
