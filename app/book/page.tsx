import type { Metadata } from "next";
import Image from "next/image";
import RequestForm from "./RequestForm";
import ArtistIntro from "../components/ArtistIntro";
import ScrollToTarget from "../components/ScrollToTarget";
import HostAvatar from "../host/HostAvatar";
import { posterAspect } from "../lib/poster-formats";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to book a show.",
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

const H3 = "text-xs text-neutral-400 uppercase tracking-wider mb-2";

export default async function BookPage() {
  return (
    <div>
      <div className="mb-6 lg:flex lg:items-center lg:gap-6">
        <div className="hidden lg:block shrink-0">
          <HostAvatar />
        </div>
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl font-medium tracking-tight">Book a show</h2>
          <div className="flex items-center gap-4 mt-3 lg:mt-2">
            <div className="lg:hidden shrink-0">
              <HostAvatar />
            </div>
            <p className="text-neutral-500 dark:text-neutral-400 min-w-0">
              Pick what you can help with, add your contact, and I&apos;ll call you to talk through
              dates and fees. Scroll down for clips of me live, my latest singles, and my story.
            </p>
          </div>
        </div>
      </div>

      <div data-balance-columns className="flex flex-col lg:flex-row gap-8 lg:items-start">
        <div className="lg:w-1/2 lg:shrink-0 space-y-6">
          <div
            className="relative -mx-5 w-[calc(100%+2.5rem)] max-w-none overflow-hidden sm:mx-auto sm:w-full sm:max-w-[320px] sm:rounded-lg lg:mx-0 lg:max-w-none"
            style={{ aspectRatio: posterAspect() }}
          >
            <Image
              src="/images/home/new-era-1.jpg"
              alt="Peyt Spencer seated on a couch"
              fill
              priority
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="object-cover object-[50%_70%]"
            />
          </div>

          <div
            id="confirm-form"
            className="scroll-mt-6 rounded-lg bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900"
          >
            <RequestForm itemLimit={BRING.length} />
          </div>
        </div>

        <div className="flex-1 min-w-0 w-full space-y-8">
          <p className="max-w-prose text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
          I&apos;m a rapper from Bellevue, Washington. In August 2026 I left my software engineering
            job at Microsoft to be a full-time artist, and I&apos;m touring North America with From The
            Ground Up, an hour of uplifting hip-hop for all ages. In 2026 I did 29 shows in 24 cities,
            including public schools, coffee shops, community centers, libraries and living rooms. I
            bring my own equipment, need under half an hour to set up, and stay afterward to connect
            and take photos.
            </p>
          <ArtistIntro />

          <section>
            <h3 className={H3}>I bring</h3>
            <ul className="space-y-1.5 text-base text-neutral-700 dark:text-neutral-300">
              {BRING.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <p className="mt-3 max-w-prose text-base text-neutral-700 dark:text-neutral-300">{NEED}</p>
          </section>
        </div>
      </div>
      <ScrollToTarget targetId="confirm-form" label="Scroll up to book" direction="up" spacer />
    </div>
  );
}
