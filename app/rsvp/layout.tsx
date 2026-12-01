import { Metadata } from "next";
import { ADMISSION_LINE } from "../lib/poster-defaults";

const title = "RSVP | From The Ground Up";
const description = `RSVP for From The Ground Up - a rap concert and a conversation by Microsoft alum Peyt Spencer. ${ADMISSION_LINE}.`;
const ogImage = "https://peytspencer.com/api/og/rsvp";

export const metadata: Metadata = {
  alternates: { canonical: "/rsvp" },
  title,
  description,
  openGraph: {
    title,
    description,
    images: [{ url: ogImage, width: 1224, height: 1584 }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [ogImage],
  },
};

export default function RSVPLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
