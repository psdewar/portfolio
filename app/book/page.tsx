import type { Metadata } from "next";
import BookLayout from "./BookLayout";
import { BookForm, PreviewPoster } from "./BookPair";
import { FormStoreProvider } from "./FormStore";

export const metadata: Metadata = {
  title: { absolute: "Book Peyt Spencer" },
  description:
    "An hour of uplifting hip-hop for all ages. What the show needs, and a form to book me for an hour.",
  alternates: { canonical: "https://peytspencer.com/book" },
};

export const revalidate = 300;

export default function BookPage() {
  return (
    <FormStoreProvider>
      <BookLayout
        poster={<PreviewPoster />}
        form={<BookForm id="confirm-form" />}
        formBottom={<BookForm id="confirm-form-bottom" />}
        bio
      />
    </FormStoreProvider>
  );
}
