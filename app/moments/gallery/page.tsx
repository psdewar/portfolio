import type { Metadata } from "next";
import GalleryPlayer from "../GalleryPlayer";
import SunScheme from "../../components/SunScheme";
import { getFeaturedGalleryItems } from "../../api/shared/moments";
import { shareImage } from "../../lib/share-image";

const title = "Moments from the road";
const description = "Photos and videos from From The Ground Up concerts across North America.";
const url = "https://peytspencer.com/moments/gallery";
const image = shareImage("moments", "From The Ground Up");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/moments/gallery" },
  openGraph: {
    title,
    description,
    url,
    siteName: "Peyt Spencer",
    images: [image],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [image],
  },
};

export const dynamic = "force-dynamic";

export default async function GalleryPage() {
  const items = await getFeaturedGalleryItems();
  return (
    <div className="mx-auto w-full max-w-5xl px-4">
      <SunScheme />
      <h1 className="sr-only">{title}</h1>
      <GalleryPlayer items={items} />
    </div>
  );
}
