import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL, getActiveInvite, getVerseSong } from "../../lib/verse";
import { VerseClient } from "./VerseClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const invite = await getActiveInvite(token);
  const song = invite && getVerseSong(invite.song);
  if (!song) return { robots: { index: false, follow: false, nocache: true } };
  const title = `Peyt Spencer invited you to collaborate on ${song.title}`;
  const image = `${SITE_URL}/api/og/verse/${song.id}`;
  const alt = `${song.title} cover`;
  return {
    title: { absolute: title },
    description: null,
    robots: { index: false, follow: false, nocache: true },
    referrer: "no-referrer",
    openGraph: { type: "website", siteName: "Peyt Spencer", title, images: [{ url: image, width: 1200, height: 630, alt }] },
    twitter: { card: "summary_large_image", title, images: [{ url: image, alt }] },
  };
}

export default async function VersePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await getActiveInvite(token);
  const song = invite && getVerseSong(invite.song);
  if (!invite || !song) notFound();
  return (
    <VerseClient
      token={token}
      name={invite.name}
      line={invite.line}
      songId={song.id}
      songTitle={song.title}
      cover={song.cover}
      duration={song.duration}
      downloads={invite.downloads}
    />
  );
}
