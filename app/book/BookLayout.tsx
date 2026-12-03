import type { ReactNode } from "react";
import Image from "next/image";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import { StoryButton } from "../components/StoryReadMore";
import StorySection from "../components/StorySection";
import { getTourCounts } from "../lib/shows";
import { storyParagraphs } from "../data/story";
import { Tile, VerticalStrip, type RowClip } from "../components/VideoRow";
import BookSingles from "./BookSingles";
import { ENERGY_VIDEO_IDS, getVideoMetadata } from "../lib/videos.config";
import { ACCENT_BG, ACCENT_TEXT, BOOK_CTA, CONTROL_RADIUS, ROW_GAP_AFTER_CAPTION } from "./book-tokens";
import PosterPanel, { MobilePoster } from "./PosterPanel";
import FormCtaLink from "./FormCtaLink";

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft to be a full-time artist, and I'm touring the U.S. and Canada to present my rap concert for all ages, From The Ground Up. In 2026, I did 29 shows in 24 cities, including public schools, coffee shops, community centers, libraries, and living rooms.";

const CAPTIONS: Record<string, string> = {
  "concert-where-i-wanna-be": "Hemingway, SC",
  "concert-where-i-wanna-be-title": "Carvers Bay Early College & Career High School",
  "concert-fulton-md": "Fulton, MD · House party",
  "concert-so-gone-mexico": "Tulum, Mexico · Wedding",
  "concert-ftgu-intro": "Lyle, WA · Youth retreat",
};

export default async function BookLayout({
  poster,
  form,
  bio = false,
  story = false,
}: {
  poster: ReactNode;
  form: ReactNode;
  bio?: boolean;
  story?: boolean;
}) {
  const paragraphs = storyParagraphs(await getTourCounts());
  const clips: RowClip[] = ENERGY_VIDEO_IDS.flatMap((id) => {
    const m = getVideoMetadata(id);
    if (!m) return [];
    const caption = CAPTIONS[id] ?? "";
    if (m.srcLandscape && m.thumbnailLandscape)
      return [{ id, src: m.srcLandscape, poster: m.thumbnailLandscape, title: m.title, caption, captionTitle: CAPTIONS[`${id}-title`], landscape: true }];
    return [{ id, src: m.src, poster: m.thumbnail ?? "", title: m.title, caption }];
  });
  const wide = clips.find((c) => c.landscape);
  const tall = clips.filter((c) => !c.landscape);
  return (
    <div
      className={`flex flex-col gap-10 lg:gap-x-[var(--grid-gap)] ${ROW_GAP_AFTER_CAPTION}`}
      style={{ fontFamily: "var(--font-parkinsans), var(--font-instrument), sans-serif", "--grid-gap": "12px" } as React.CSSProperties}
    >
      <div className="flex flex-col gap-10 lg:gap-[var(--grid-gap)]">
      {/* Same container math as VideoRow, so the photo and text column share its edges. */}
      <div style={{ containerType: "inline-size" }}>
        <section
          className="grid gap-10 lg:grid-cols-[calc(var(--row-h)*16/9)_minmax(0,1fr)] lg:gap-[var(--grid-gap)]"
          style={
            {
              "--row-h": "calc((100cqw - 3 * var(--grid-gap)) / 3.465)",
              "--title": "calc((100cqw - var(--row-h) * 16 / 9 - var(--grid-gap)) / 4.4)",
            } as React.CSSProperties
          }
        >
          <div className="relative -mx-5 aspect-square overflow-hidden sm:mx-0 lg:self-start">
            <Image
              src="/Jan23OpenMicNight-08_Original.jpg"
              alt="Peyt Spencer performing at the mic"
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover object-[60%_20%] lg:object-[60%_35%]"
            />
          </div>
          <div className="flex flex-col lg:items-start lg:justify-between">
            <div>
              <div className="leading-[0.88]">
                <div className="text-[clamp(3rem,15vw,9rem)] font-extrabold lg:text-[length:var(--title)]">
                  <div className={`whitespace-nowrap text-[0.42em] uppercase leading-[0.95] tracking-[0.02em] ${ACCENT_TEXT}`}>From The</div>
                </div>
                <div className="mt-1 text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Ground
                </div>
                <div className="flex items-baseline gap-[0.1em] whitespace-nowrap text-[clamp(3rem,15vw,9rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Up
                  {/* Flex baseline is the first line, so lift one line to seat the second on UP's baseline. */}
                  <span className={`-mb-[0.95em] block -translate-y-[0.95em] text-[0.42em] leading-[0.95] tracking-[0.02em] ${ACCENT_TEXT}`}>
                    Concert
                    <br />
                    Series
                  </span>
                </div>
              </div>
              <p className="text-lg text-neutral-600 dark:text-neutral-300">by Peyt Spencer</p>
            </div>
            {bio && (
              <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-neutral-700 lg:mt-0 lg:text-[16.5px] dark:text-neutral-300">
                {BIO}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-[var(--grid-gap,12px)] lg:mt-0 lg:flex-row">
              <FormCtaLink
                id="hero-cta"
                targetId="confirm-form"
                className={`inline-flex min-h-11 w-full items-center justify-center lg:w-auto lg:justify-start ${CONTROL_RADIUS} ${ACCENT_BG} px-5 font-semibold text-white`}
              >
                {BOOK_CTA}
              </FormCtaLink>
              {bio && (
                <StoryButton
                  paragraphs={paragraphs}
                  label="Read more about me"
                  className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center bg-neutral-100 px-5 font-semibold text-black hover:bg-neutral-200 dark:bg-white dark:text-black dark:hover:bg-neutral-200 lg:w-auto lg:justify-start ${CONTROL_RADIUS}`}
                />
              )}
            </div>
          </div>
        </section>
      </div>

      <div style={{ containerType: "inline-size" }}>
        <div
          className={`grid gap-10 lg:grid-cols-[calc(var(--row-h)*16/9)_minmax(0,1fr)] lg:gap-x-[var(--grid-gap)] ${ROW_GAP_AFTER_CAPTION}`}
          style={{ "--row-h": "calc((100cqw - 3 * var(--grid-gap)) / 3.465)" } as React.CSSProperties}
        >
          {wide && <Tile clip={wide} />}
          <BookSingles />
          <StopsWall />
          <VerticalStrip clips={tall} />
        </div>
      </div>
      </div>

      <div style={{ containerType: "inline-size" }}>
      <div
        className="grid gap-10 pb-[max(2rem,var(--player-h,0px))] split:grid-cols-[calc((100cqw-3*var(--grid-gap))/3.465*16/9)_minmax(0,1fr)] split:gap-[var(--grid-gap)]"
      >
        <div className="hidden split:col-start-2 split:row-start-1 split:block"><div className="split:sticky split:top-7 split:self-start"><PosterPanel>{poster}</PosterPanel></div></div>
        <div className="min-w-0 split:col-start-1 split:row-start-1">{form}</div>
        <div className="split:hidden"><MobilePoster>{poster}</MobilePoster></div>
        {story && <div className="min-w-0 split:col-span-2"><StorySection /></div>}
      </div>
      </div>
      <ScrollToTarget targetId="confirm-form" hideWhileId="hero-cta" label={BOOK_CTA} />
    </div>
  );
}
