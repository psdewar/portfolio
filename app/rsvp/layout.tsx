import { Metadata } from "next";
import { ADMISSION_LINE } from "../lib/poster-defaults";
import { shareImage } from "../lib/share-image";

const title = "RSVP | From The Ground Up";
const description = `RSVP for From The Ground Up - a rap concert and a conversation by Microsoft alum Peyt Spencer. ${ADMISSION_LINE}.`;
const image = shareImage("rsvp", "RSVP for From The Ground Up");

export const metadata: Metadata = {
  alternates: { canonical: "/rsvp" },
  title,
  description,
  openGraph: {
    title,
    description,
    images: [image],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [image],
  },
};

export default function RSVPLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
