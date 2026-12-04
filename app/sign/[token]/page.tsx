import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { accessForPage, getLetter } from "../../lib/sign";
import { SentState } from "./SentState";
import { UnlockForm } from "./UnlockForm";
import { LetterEditor } from "./LetterEditor";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Letter",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  openGraph: {
    title: "A letter for your signature",
    description: "Open to read and sign.",
    images: [{ url: "https://peytspencer.com/api/og/sign", width: 1290, height: 1620, alt: "Sign and send in three steps" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "A letter for your signature",
    description: "Open to read and sign.",
    images: ["https://peytspencer.com/api/og/sign"],
  },
};

export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const letter = await getLetter(token);
  if (!letter) notFound();
  const access = await accessForPage(token);
  if (!access) return <UnlockForm token={token} />;
  if (letter.signed_at) return <SentState token={token} />;
  return <LetterEditor token={token} mode={access} definition={letter.definition} />;
}
