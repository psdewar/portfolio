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
