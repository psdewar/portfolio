import type { Metadata } from "next";
import FeedPage from "../components/FeedPage";
import { shareImage } from "../lib/share-image";

const title = "Peyt Spencer live";
const description = "Watch Peyt Spencer perform live.";
const url = "https://peytspencer.com/watch";
const image = shareImage("home", title);

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, siteName: "Peyt Spencer", type: "website", images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

export default function Page() {
  return <FeedPage />;
}
