import type { Metadata } from "next";
import { ShopTabs, type ShopTab } from "../components/ShopTabs";
import { shareImage } from "../lib/share-image";

const DESCRIPTION =
  "The All I Need Is Patience tee in navy, forest, or maroon, and Exhibit PSD, the 2015 design that used to only sell at shows.";

const image = shareImage("shop", "Peyt Spencer Shop");

export const metadata: Metadata = {
  title: "Shop: Patience & Exhibit PSD Tees",
  description: DESCRIPTION,
  alternates: { canonical: "/shop" },
  openGraph: {
    title: "Get your Peyt Spencer merch",
    description: DESCRIPTION,
    images: [image],
  },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; color?: string }>;
}) {
  const { tab, color } = await searchParams;
  const initialTab: ShopTab = tab === "exhibit" ? "exhibit" : "patience";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-3 pb-4 sm:px-6 lg:pb-8 lg:px-8 lg:pt-6">
      <h1 className="sr-only">Peyt Spencer shop</h1>
      <ShopTabs initialTab={initialTab} initialColor={color} />
    </div>
  );
}
