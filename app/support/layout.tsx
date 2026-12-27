import type { Metadata } from "next";
import { SUPPORTER_COPY } from "../data/supporter-config";
import { shareImage } from "../lib/share-image";

const image = shareImage("support", "Support my tour monthly");

export const metadata: Metadata = {
  alternates: { canonical: "/support" },
  title: "Support",
  description:
    SUPPORTER_COPY.metaDescription,
  openGraph: {
    title: "Support my tour monthly",
    description:
      SUPPORTER_COPY.metaDescription,
    images: [image],
  },
  twitter: {
    card: "summary_large_image",
    title: "Support my tour monthly",
    description:
      SUPPORTER_COPY.metaDescription,
    images: [image],
  },
};

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
