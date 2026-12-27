import { Metadata } from "next";
import { getStreamStatus } from "../lib/live";
import { getShowHistory } from "../lib/shows";
import { shareImage } from "../lib/share-image";

const image = shareImage("live", "Peyt Spencer live");

const description =
  "Watch rapper and Microsoft alum Peyt Spencer live. From The Ground Up North American tour.";

export async function generateMetadata(): Promise<Metadata> {
  // Asked fresh: a cached answer is served stale once, which for a link shared hours later still says live.
  // A half-sent answer from the chat server must not take the page down.
  const { live } = await getStreamStatus("live").catch(() => ({ live: false }));
  const title = live ? "Peyt Spencer is live now" : "Get notified when I go live";
  return {
    alternates: { canonical: "/live" },
    title: "Live",
    description,
    openGraph: { title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

const performer = {
  "@type": "MusicGroup",
  name: "Peyt Spencer",
  "@id": "https://peytspencer.com/#artist",
};

export default async function LiveLayout({ children }: { children: React.ReactNode }) {
  const shows = (await getShowHistory()).filter((e) => e.description && e.location);

  const eventsSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Peyt Spencer Live Shows",
    itemListElement: shows.map((show) => {
      const [city, region] = (show.location ?? "").split(", ");
      return {
        "@type": "MusicEvent",
        name: show.title,
        startDate: show.date,
        location: {
          "@type": "Place",
          name: show.description,
          address: {
            "@type": "PostalAddress",
            addressLocality: city,
            addressRegion: region,
          },
        },
        performer,
      };
    }),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventsSchema) }}
      />
      {children}
    </>
  );
}
