import type { Metadata } from "next";
import BookLayout from "./BookLayout";
import { BookForm, PreviewPoster } from "./BookPair";
import { OPEN_INVITE_SLUG } from "../lib/shows-shared";
import { signSlug } from "../lib/confirm";
import { PosterPreviewProvider } from "./PosterPreview";
import { shareImage } from "../lib/share-image";

const image = shareImage("book", "Book Peyt Spencer");

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to put on the concert.",
  alternates: { canonical: "https://peytspencer.com/book" },
  openGraph: {
    title: "Book Peyt Spencer",
    description:
      "An hour of uplifting hip-hop for all ages. What the show needs, and a form to put on the concert.",
    url: "https://peytspencer.com/book",
    images: [image],
  },
  twitter: {
    card: "summary_large_image",
    title: "Book Peyt Spencer",
    description:
      "An hour of uplifting hip-hop for all ages. What the show needs, and a form to put on the concert.",
    images: [image],
  },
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
