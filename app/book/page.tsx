import type { Metadata } from "next";
import Image from "next/image";
import { getBookingCities, STATED_CITIES, STATED_SHOWS } from "./cities";
import RequestForm from "./RequestForm";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. Fees, what the show needs, and a form to request a date.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

const FEES: [string, number][] = [
  ["School assembly", 500],
  ["Library", 500],
  ["Upward Bound or youth program", 600],
  ["College", 750],
  ["Employee group", 750],
  ["Community show", 500],
];

const NEEDS = [
  "A room for about 100 and a power outlet near the stage.",
  "30 minutes to set up.",
  "A staff member present for student shows.",
  "I bring my own sound system, or plug into yours.",
];

const parkinsans = { fontFamily: "var(--font-parkinsans), sans-serif" };
const bebas = { fontFamily: "var(--font-bebas), sans-serif" };

const H2 = "mb-5 text-2xl font-bold text-gray-900 dark:text-white";
const ACCENT = "text-blue-600 dark:text-blue-400";

export default async function BookPage() {
  const { shows, cities } = await getBookingCities();
  const showCities = shows === STATED_SHOWS && cities.length === STATED_CITIES;

  return (
    <div className="bg-white text-gray-900 dark:bg-gray-900 dark:text-white" style={parkinsans}>
      <section className="grid lg:h-[calc(100svh-65px)] lg:min-h-[520px] lg:max-h-[860px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="relative h-[48svh] min-h-[280px] lg:h-auto">
          <Image
            src="/images/home/new-era-1.jpg"
            alt="Peyt Spencer seated on a couch"
            fill
            priority
            sizes="(min-width: 1024px) 42vw, 100vw"
            className="object-cover object-[50%_70%]"
          />
        </div>
        <div className="flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14">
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
              Request a date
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
            Where I&apos;ve played
          </h2>
          <ul
            className="flex flex-wrap gap-x-[0.3em] text-[clamp(2.6rem,8.2vw,6.5rem)] uppercase leading-[0.92]"
            style={bebas}
          >
            {cities.map((c, i) => (
              <li key={c} className={i % 3 === 1 ? ACCENT : ""}>
                {c}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-12 sm:px-10 md:grid-cols-2">
        <section>
          <h2 className={H2}>Fees</h2>
          <ul className="max-w-sm space-y-2 text-lg">
            {FEES.map(([label, fee]) => (
              <li key={label} className="flex justify-between gap-4">
                <span>{label}</span>
                <span className="font-semibold">${fee}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            Travel is included unless we agree otherwise.
          </p>
        </section>
        <section>
          <h2 className={H2}>What the show needs</h2>
          <ul className="space-y-2 text-lg">
            {NEEDS.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="mt-4 font-semibold">W-9 and performance agreement ready.</p>
        </section>
      </div>

      <section id="request" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-20 pt-6 sm:px-10">
        <h2 className={H2}>Request a date</h2>
        <div className="max-w-3xl">
          <RequestForm />
        </div>
      </section>
    </div>
  );
}
