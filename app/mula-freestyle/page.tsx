import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { shareImage } from "../lib/share-image";

const image = shareImage("listen", "Peyt Spencer Music");

export const metadata: Metadata = {
  openGraph: { images: [image] },
  twitter: { card: "summary_large_image", images: [image] },
};

export default function Page() {
  redirect("/listen?play=mula-freestyle");
}
