import type { ReactNode } from "react";
import Image from "next/image";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import { StoryLink } from "../components/StoryReadMore";
import StorySection from "../components/StorySection";
import { getTourCounts } from "../lib/shows";
import { storyParagraphs } from "../data/story";
import VideoRow, { type RowClip } from "../components/VideoRow";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";
import HourInfo from "./HourInfo";
import PosterPanel from "./PosterPanel";

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft to be a full-time artist, and I'm touring North America with From The Ground Up, an hour of uplifting hip-hop for all ages. In 2026, I did 29 shows in 24 cities, including public schools, coffee shops, community centers, libraries and living rooms. I bring my own equipment, need under half an hour to set up, and stay afterward to connect and take photos.";

const CAPTIONS: Record<string, string> = {
  "concert-where-i-wanna-be": "Hemingway, SC",
  "concert-fulton-md": "Fulton, MD",
  "concert-so-gone-mexico": "Tulum, Mexico · Guest appearance",
  "concert-ftgu-intro": "Lyle, WA · Guest appearance",
};

// `form` and `formBottom` mirror one another (ids confirm-form and confirm-form-bottom); the poster pins beside the first.
export default async function BookLayout({
  poster,
  form,
  formBottom,
  bio = false,
  story = false,
}: {
  poster: ReactNode;
  form: ReactNode;
  formBottom: ReactNode;
  bio?: boolean;
  story?: boolean;
}) {
  const paragraphs = storyParagraphs(await getTourCounts());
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
      {/* Same container math as VideoRow, so the photo and text column share its edges. */}
      <div style={{ containerType: "inline-size" }}>
        <section
          className="grid gap-10 lg:grid-cols-[calc(var(--row-h)*16/9)_minmax(0,1fr)] lg:items-start lg:gap-3"
          style={
            {
              "--row-h": "calc((100cqw - 36px) / 3.465)",
              "--title": "min(calc((100cqw - var(--row-h) * 16 / 9 - 12px) / 4.4), calc((var(--row-h) - 124px) / 1.76))",
            } as React.CSSProperties
          }
        >
          <div className="relative h-[40svh] min-h-[240px] overflow-hidden rounded-lg lg:h-[var(--row-h)] lg:min-h-0">
            <Image
              src="/images/home/new-era-1.jpg"
              alt="Peyt Spencer seated on a couch"
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover object-[50%_85%]"
            />
          </div>
          <div className="flex flex-col items-start lg:h-[var(--row-h)] lg:justify-between">
            <div>
              <div className="leading-[0.88]">
                <div className="-mt-[0.06em] text-[clamp(1.4rem,3.4vw,2.6rem)] font-bold uppercase tracking-[0.06em] text-blue-600 dark:text-blue-400">
                  From The
                </div>
                <div className="mt-1 text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Ground
                </div>
                <div className="flex items-baseline gap-[0.1em] whitespace-nowrap text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Up
                  {/* Flex baseline is the first line, so lift one line to seat the second on UP's baseline. */}
                  <span className="-mb-[0.95em] block -translate-y-[0.95em] text-[0.42em] leading-[0.95] tracking-[0.02em] text-blue-600 dark:text-blue-400">
                    Concert
                    <br />
                    Series
                  </span>
                </div>
              </div>
              <p className="text-lg text-neutral-600 dark:text-neutral-300">by Peyt Spencer</p>
            </div>
            <div className="relative mt-6 flex items-center gap-1 lg:mt-0">
              <a
                href="#confirm-form"
                className="inline-flex min-h-11 items-center rounded-[var(--btn-r)] bg-blue-600 px-5 font-semibold text-white hover:bg-blue-700"
              >
                Book me for an hour
              </a>
              <HourInfo />
            </div>
          </div>
        </section>
      </div>

      <VideoRow clips={clips} />

      <div className="flex flex-col gap-10 split:flex-row-reverse split:items-start split:gap-12">
        <PosterPanel>{poster}</PosterPanel>
        <div className="flex min-w-0 flex-col gap-10 pb-[max(2rem,var(--player-h,0px))] split:w-[min(36rem,52%)] split:flex-none">
          {form}
          {bio && (
            <p className="text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
              {BIO} <StoryLink paragraphs={paragraphs} label="Read more about me" />
            </p>
          )}
          <StopsWall />
          {story && <StorySection />}
          {formBottom}
        </div>
      </div>
      <ScrollToTarget targetIds={["confirm-form", "confirm-form-bottom"]} label="Book me for an hour" />
    </div>
  );
}
