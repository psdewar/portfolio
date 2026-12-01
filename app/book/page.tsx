import type { Metadata } from "next";
import BookLayout, { BRING } from "./BookLayout";
import BookPair from "./BookPair";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to book a show.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

export default function BookPage() {
  return (
    <BookLayout
      cta="Book a show"
      scrollLabel="Book a show"
      bio
      pair={<BookPair itemLimit={BRING.length} />}
    />
  );
}
