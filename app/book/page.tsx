import type { Metadata } from "next";
import BookLayout, { BRING } from "./BookLayout";
import RequestForm from "./RequestForm";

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
      form={
        <div
          id="confirm-form"
          className="mx-auto max-w-[640px] scroll-mt-6 rounded-lg bg-neutral-100 p-5 sm:p-6 dark:bg-neutral-900"
        >
          <RequestForm itemLimit={BRING.length} />
        </div>
      }
    />
  );
}
