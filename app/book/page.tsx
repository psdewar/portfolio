import type { Metadata } from "next";
import BookLayout from "./BookLayout";
import { BookForm, PreviewPoster } from "./BookPair";
import { OPEN_INVITE_SLUG } from "../lib/shows-shared";
import { signSlug } from "../lib/confirm";
import { PosterPreviewProvider } from "./PosterPreview";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to put on the concert.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

export default function BookPage() {
  return (
    <PosterPreviewProvider>
      <BookLayout
        poster={<PreviewPoster />}
        form={<BookForm slug={OPEN_INVITE_SLUG} sig={signSlug(OPEN_INVITE_SLUG)} />}
        bio
      />
    </PosterPreviewProvider>
  );
}
