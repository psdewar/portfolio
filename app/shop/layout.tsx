import type { Metadata } from "next";
import { shareImage } from "../lib/share-image";

const image = shareImage("shop", "Peyt Spencer Shop");

export const metadata: Metadata = {
  title: "Shop",
  description: "T-shirts and music downloads. The full catalog in one bundle.",
  openGraph: {
    title: "Get your Peyt Spencer merch",
    description: "T-shirts and music downloads. The full catalog in one bundle.",
    images: [image],
  },
  twitter: {
    card: "summary_large_image",
    title: "Get your Peyt Spencer merch",
    description: "T-shirts and music downloads. The full catalog in one bundle.",
    images: [image],
  },
};

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return children;
}
