import type { Metadata } from "next";
import BookLayout from "./BookLayout";
import { BookForm, PreviewPoster } from "./BookPair";
import { PosterPreviewProvider } from "./PosterPreview";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to book me for an hour.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

export default function BookPage() {
  return (
    <PosterPreviewProvider>
      <BookLayout
        poster={<PreviewPoster />}
        form={<BookForm />}
        bio
      />
    </PosterPreviewProvider>
  );
}
