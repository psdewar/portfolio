import type { ReactNode } from "react";
import Image from "next/image";
import ScrollToTarget from "../components/ScrollToTarget";
import StopsWall from "../components/StopsWall";
import { StoryButton } from "../components/StoryReadMore";
import { getTourCounts } from "../lib/shows";
import { storyParagraphs } from "../data/story";
import { Tile, VerticalStrip, type RowClip } from "../components/VideoRow";
import BookSingles from "./BookSingles";
import { ENERGY_VIDEO_IDS, rowClipFor } from "../lib/videos.config";
import { ACCENT_BG, ACCENT_DISPLAY_LG, BOOK_CTA, CONTROL_RADIUS, GOLD_SCOPE, ROW_GAP_AFTER_CAPTION } from "./book-tokens";
import PosterPanel, { MobilePoster } from "./PosterPanel";
import FormCtaLink from "./FormCtaLink";
import { BOOK_END } from "../components/feedEnds";

const BIO =
  "I'm a rapper from Bellevue, Washington. This past August, I left my software engineering job at Microsoft after 10 years to be a full-time artist, and now I'm touring the U.S. and Canada to present my rap concert for all ages, From The Ground Up. In 2026, I did 29 concerts in 24 cities, including schools, libraries, cafés, community centers, backyards, and living rooms.";

export default async function BookLayout({
  poster,
  form,
  bio = false,
}: {
  poster: ReactNode;
  form: ReactNode;
  bio?: boolean;
}) {
  const paragraphs = storyParagraphs(await getTourCounts());
  const clips: RowClip[] = ENERGY_VIDEO_IDS.flatMap((id) => rowClipFor(id) ?? []);
  const wide = clips.find((c) => c.landscape);
  const tall = clips.filter((c) => !c.landscape);
  return (
    <div
      className={`flex flex-col gap-10 lg:gap-x-[var(--grid-gap)] ${ROW_GAP_AFTER_CAPTION} ${GOLD_SCOPE}`}
      style={{ fontFamily: "var(--font-parkinsans), var(--font-instrument), sans-serif", "--grid-gap": "12px" } as React.CSSProperties}
    >
      <div className="flex flex-col gap-10 lg:gap-[var(--grid-gap)]">
      {/* Same container math as VideoRow, so the photo and text column share its edges. */}
      <div style={{ containerType: "inline-size" }}>
        <section
          className="relative grid gap-5 lg:grid-cols-[calc(var(--row-h)*16/9)_minmax(0,1fr)] lg:gap-[var(--grid-gap)]"
          style={
            {
              "--row-h": "calc((100cqw - 3 * var(--grid-gap)) / 3.465)",
              "--title": "calc(var(--row-h) * 16 / 9 / 4.4)",
            } as React.CSSProperties
          }
        >
          <div className="relative -mx-5 aspect-square overflow-hidden sm:mx-0 lg:col-start-2 lg:row-start-1 lg:self-start">
            <Image
              src="/Jan23OpenMicNight-08_Original.jpg"
              alt="Peyt Spencer performing at the mic"
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover object-[60%_20%] lg:object-[60%_35%]"
            />
            {/* Soft shade from the top-left corner so white type reads over the bright window. Phones only. */}
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_0%_0%,rgba(5,8,16,0.8),rgba(5,8,16,0.45)_55%,transparent)] lg:hidden" />
          </div>
          <div className="flex flex-col lg:col-start-1 lg:row-start-1 lg:items-start lg:justify-between lg:gap-6">
            <div className="absolute left-0 top-0 z-10 pt-3 lg:static lg:pt-0">
              <h1 className="block leading-[0.88] text-ftgu-cream lg:[color:inherit]">
                <span className="block text-[clamp(2.85rem,14.25vw,8.55rem)] font-extrabold lg:text-[length:var(--title)]">
                  <span className={`block whitespace-nowrap text-[0.42em] uppercase leading-[0.95] tracking-[0.02em] text-ftgu-gold ${ACCENT_DISPLAY_LG}`}>From The</span>
                </span>
                <span className="mt-1 block -ml-[0.7px] lg:ml-0 text-[clamp(2.85rem,14.25vw,8.55rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Ground
                </span>
                <span className="flex items-baseline gap-[0.1em] whitespace-nowrap -ml-[2px] lg:ml-0 text-[clamp(2.85rem,14.25vw,8.55rem)] font-extrabold uppercase tracking-[-0.01em] lg:text-[length:var(--title)]">
                  Up
                  {/* Flex baseline is the first line, so lift one line to seat the second on UP's baseline. */}
                  <span className={`-mb-[0.95em] block -translate-y-[0.95em] text-[0.42em] leading-[0.95] tracking-[0.02em] text-ftgu-gold ${ACCENT_DISPLAY_LG}`}>
                    Concert
                    <br />
                    Series
                  </span>
                </span>
              </h1>
              <p className="text-lg text-white lg:text-neutral-600 lg:dark:text-neutral-300">by Peyt Spencer</p>
            </div>
            {bio && (
              <p className="mt-0 max-w-[60ch] text-base leading-relaxed text-neutral-700 lg:mt-0 lg:text-[16.5px] dark:text-neutral-300">
                {BIO}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-[var(--grid-gap,12px)] lg:mt-0 lg:flex-row lg:flex-wrap">
              <FormCtaLink
                id="hero-cta"
                targetId="confirm-form"
                className={`inline-flex min-h-11 w-full items-center justify-center whitespace-nowrap lg:w-auto lg:justify-start ${CONTROL_RADIUS} ${ACCENT_BG} px-5 `}
              >
                {BOOK_CTA}
              </FormCtaLink>
              {bio && (
                <StoryButton
                  paragraphs={paragraphs}
                  label="Read more about me"
                  className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center whitespace-nowrap border border-ftgu-cream bg-transparent px-5 font-semibold text-ftgu-cream hover:bg-[rgba(240,237,230,0.08)] lg:w-auto lg:justify-start ${CONTROL_RADIUS}`}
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
          {wide && <Tile clip={wide} expand end={BOOK_END} className="lg:relative lg:z-10" />}
          <BookSingles />
        </div>
      </div>
      <div className="lg:mt-5"><StopsWall /></div>
      <div className="lg:mt-5"><VerticalStrip clips={tall} expand end={BOOK_END} /></div>
      </div>

      <div style={{ containerType: "inline-size" }}>
      <div
        className="grid gap-10 pb-[max(2rem,var(--player-h,0px))] split:grid-cols-[calc((100cqw-3*var(--grid-gap))/3.465*16/9)_minmax(0,1fr)] split:gap-[var(--grid-gap)]"
      >
        <div className="hidden split:col-start-2 split:row-start-1 split:block"><div className="split:sticky split:top-7 split:self-start"><PosterPanel>{poster}</PosterPanel></div></div>
        <div className="min-w-0 split:col-start-1 split:row-start-1">{form}</div>
        <div className="split:hidden"><MobilePoster>{poster}</MobilePoster></div>
      </div>
      </div>
      <ScrollToTarget targetId="confirm-form" hideWhileId="hero-cta" label={BOOK_CTA} />
    </div>
  );
}
