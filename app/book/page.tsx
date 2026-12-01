import type { Metadata } from "next";
import BookLayout from "./BookLayout";
import { BookForm, DraftProvider, PreviewPoster } from "./BookPair";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to book a show.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

export default function BookPage() {
  return (
    <DraftProvider>
      <BookLayout scrollLabel="Book a show" bio poster={<PreviewPoster />} form={<BookForm />} />
    </DraftProvider>
  );
}
