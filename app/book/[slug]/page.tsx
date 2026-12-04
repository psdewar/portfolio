import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import PosterClean from "../../components/PosterClean";
import { getShowBySlug, isShowDraft, isResidence, needsHostLocation } from "../../lib/shows";
import { getHostForShow } from "../../lib/sponsors";
import { posterLineForShow } from "../../fund/legs";
import { verifySlug } from "../../lib/confirm";
import { OPEN_INVITE_SLUG } from "../../lib/shows-shared";
import { POSTER_TAG } from "../../lib/poster-defaults";
import { resolveImgSrc } from "../../lib/venue-img";
import BookLayout from "../BookLayout";
import ConfirmForm from "./ConfirmForm";
import PosterScrollOverlay from "./PosterScrollOverlay";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const robots = { index: false, follow: false };
  const { slug } = await params;
  const show = await getShowBySlug(slug);
  if (!show) return { robots };

  const title = needsHostLocation(show)
    ? "Host My All-Ages Rap Concert-Conversation"
    : `All-Ages Rap Concert-Conversation in ${show.city}, ${show.region}`;
  const description =
    "Tap to hear my energy, play my latest singles, and confirm your interest.";
  const image = `https://peytspencer.com/api/og/rsvp/${slug}`;

  return {
    title,
    description,
    robots,
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sig?: string }>;
}) {
  const { slug } = await params;
  const { sig } = await searchParams;

  if (slug === OPEN_INVITE_SLUG) redirect("/book");
  if (!verifySlug(slug, sig)) notFound();

  const show = await getShowBySlug(slug);
  if (!show) notFound();

  // A press-kit invite is created without a location; the host supplies it here.
  const needsLocation = needsHostLocation(show);
  const posterLine = await posterLineForShow(show);

  const posterEl = (
    <PosterClean
      city={show.city}
      region={show.region}
      venue={show.venue ?? undefined}
      venueLabel={show.venueLabel ?? undefined}
      posterLine={posterLine || undefined}
      address={show.address ?? undefined}
      hideHost={!!show.hideHost || show.visibility === "private"}
      date={show.date}
      doorTime={show.doorTime}
      doorLabel={show.doorLabel ?? undefined}
      tags={show.tags || POSTER_TAG}
      slug={slug}
      showQr
      invite={needsLocation}
      photoSrc={resolveImgSrc(show.bgImg ?? "") || undefined}
    />
  );

  const hostRecord = await getHostForShow(slug);
  const host = {
    name: hostRecord?.name || "",
    email: hostRecord?.email || "",
    phone: hostRecord?.phone || "",
    items: hostRecord?.items || [],
  };
  // An email on file means this host already signed (the confirm POST requires one),
  // so the booking is done; a show I created for the leg still needs its host.
  if (!isShowDraft(show) && host.email.trim()) {
    redirect(show.visibility === "private" ? "/rsvp" : `/rsvp/${slug}`);
  }

  // The publish note only holds while the show is still a draft.
  const showsPublishNote = isShowDraft(show) && show.visibility !== "private";
  const hasSplit = host.items.includes("50/50 donation split");

  const panel = (
    <div id="confirm-form" className="-mx-5 scroll-mt-6 bg-neutral-100 p-5 sm:mx-0 sm:p-6 dark:bg-neutral-900">
      <ConfirmForm
        slug={slug}
        sig={sig!}
        host={host}
        isPrivate={show.visibility === "private"}
        needsLocation={needsLocation}
        date={show.date}
        publishNote={showsPublishNote}
        splitNote={hasSplit}
      />
    </div>
  );

  return (
    <BookLayout
      bio
      poster={
        <>
          {posterEl}
          {show.visibility === "private" && !show.posterImg && (
            <PosterScrollOverlay note={show.privateNote ?? undefined} inPromo={!show.hidePrivateNote} />
          )}
        </>
      }
      form={panel}
    />
  );
}
