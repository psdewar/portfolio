"use client";

import Image from "next/image";
import { Fragment, memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { formatEventDate, formatEventDateShort, formatCombinedDates } from "../lib/dates";
import {
  collapseLines,
  getDoorLabel,
  getPosterLocation,
  getPosterLocationText,
  locationExtraLines,
} from "../lib/shows-shared";
import { resolveImgSrc } from "../lib/venue-img";
import { DEFAULT_TAGLINE, INVITE_HEADLINE } from "../lib/poster-defaults";
import { posterAspect, type PosterFormat } from "../lib/poster-formats";
import Lockup from "./Lockup";
import CqUnit from "./CqUnit";

export interface PamphletShowItem {
  date: string;
  city: string;
  region: string;
  venue?: string | null;
  venueLabel?: string | null;
  dateLabel?: string | null;
  doorsOpen?: string | null;
  doorTime?: string | null;
  doorLabel?: string | null;
}

interface PosterProps {
  hideHost?: boolean | null;
  date?: string;
  city?: string;
  region?: string;
  doorTime?: string;
  doorLabel?: string | null;
  venue?: string | null;
  venueLabel?: string | null;
  posterLine?: string | null;
  address?: string | null;
  taglineSuffix?: string;
  tags?: string;
  doorsOpen?: string;
  showQr?: boolean;
  showDoors?: boolean;
  venueImg?: string;
  venueImgWidth?: number;
  venueImgOffsetY?: number;
  // Custom artwork that replaces the generated poster entirely — a /public file
  // (posters/woodinville.jpg) or an image URL. Anything the page layers on top
  // (the private-concert overlay) still sits above it.
  posterImg?: string;
  // Photo behind the generated poster, replacing the default concert shot. The
  // layout, text, and QR still render on top, unlike posterImg, which replaces them.
  bgImg?: string;
  taglineAlign?: string;
  debug?: boolean;
  centerLogo?: boolean;
  pinTopRsvp?: boolean;
  rsvpLabel?: string;
  // Hide the bottom details block (date/location/doors/QR) — used for private concerts.
  hideDetails?: boolean;
  // Press-kit invite: no date to announce, so the poster asks for one instead.
  invite?: boolean;
  // Live preview with no date yet: draws the details block with the invite headline in the date slot.
  preview?: boolean;
  format?: PosterFormat;
  scale?: number;
  // Pamphlet mode — when provided, renders a multi-show list instead of single-date details.
  shows?: PamphletShowItem[];
  // Single-show slug — when set, the QR points to that show's exact form (/rsvp/<slug>).
  slug?: string;
}

function Poster({
  date,
  city,
  region,
  doorTime,
  doorLabel,
  venue,
  venueLabel,
  hideHost,
  posterLine,
  address,
  taglineSuffix,
  tags = "",
  doorsOpen = "",
  showQr = false,
  showDoors = false,
  venueImg = "",
  venueImgWidth,
  venueImgOffsetY,
  posterImg = "",
  bgImg = "",
  taglineAlign = "left",
  debug = false,
  centerLogo = false,
  pinTopRsvp = true,
  rsvpLabel = "",
  hideDetails = false,
  invite = false,
  preview = false,
  format = "pdf",
  scale = 1,
  shows,
  slug,
}: PosterProps) {
  const aspectRatio = posterAspect(format);
  const venueImgSrc = resolveImgSrc(venueImg);
  const customSrc = resolveImgSrc(posterImg);
  const bgSrc = resolveImgSrc(bgImg);

  // Debug: measure the tagline block (the minimum logo width) vs the logo.
  const taglineRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const qrLabelRef = useRef<HTMLDivElement>(null);
  const [taglineW, setTaglineW] = useState(0);
  const [logoW, setLogoW] = useState(0);
  const [qrLabelW, setQrLabelW] = useState(0);
  useEffect(() => {
    const el = qrLabelRef.current;
    if (!el) {
      setQrLabelW(0);
      return;
    }
    const measure = () => {
      const ls = parseFloat(getComputedStyle(el).letterSpacing) || 0;
      setQrLabelW(el.getBoundingClientRect().width - ls);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rsvpLabel]);
  useEffect(() => {
    if (!debug && !centerLogo) return;
    const measure = () => {
      if (taglineRef.current) setTaglineW(taglineRef.current.offsetWidth);
      if (logoRef.current) setLogoW(logoRef.current.offsetWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (taglineRef.current) ro.observe(taglineRef.current);
    if (logoRef.current) ro.observe(logoRef.current);
    return () => ro.disconnect();
  }, [debug, centerLogo, venueImgSrc, venueImgWidth, taglineSuffix]);
  const reached = logoW > 0 && taglineW > 0 && logoW >= taglineW - 1;
  const tagsList = tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3);

  const loc = getPosterLocation({ venueLabel, venue, address, city, region, hideHost }, posterLine);
  const hasLocation = !!(loc.label || loc.prefix || loc.cityRegion);
  const dateText = date ? formatEventDate(date) : preview ? "Your venue" : "";
  // Long weekday + month combos ("Saturday, September 12, 2026") wrap at full size.
  const longDate = dateText.length >= 25;

  const computedLoc = (s: PamphletShowItem) => getPosterLocationText(s);
  const resolveLoc = (s: PamphletShowItem) =>
    s.venueLabel ? collapseLines(s.venueLabel) : computedLoc(s);
  const resolveDate = (s: PamphletShowItem) => s.dateLabel ?? formatEventDateShort(s.date);
  const resolveDoors = (s: PamphletShowItem) =>
    s.doorsOpen ?? (s.doorLabel || (s.doorTime ? `Doors open at ${s.doorTime}` : ""));
  const firstLoc = shows?.[0] ? resolveLoc(shows[0]) : "";
  const allSameLocation =
    !!shows && shows.length > 1 && !!firstLoc && shows.every((s) => resolveLoc(s) === firstLoc);
  const sharedLocation = allSameLocation ? firstLoc : "";
  const sameDoors =
    !showDoors || !shows || shows.every((s) => resolveDoors(s) === resolveDoors(shows[0]));
  const isCompact = !!sharedLocation && sameDoors;
  const renderTags = (parts: string[]) => (
    <div className="tags">
      {parts.map((part, i) => (
        <span key={i} className="tag">
          {part}
          {i < parts.length - 1 && <span className="tags-separator">·</span>}
        </span>
      ))}
    </div>
  );
  const topRowParts = [...tagsList, ...(sharedLocation ? [sharedLocation] : [])];
  const compactDateStr = isCompact ? formatCombinedDates(shows?.map((s) => s.date) ?? []) : "";
  const compactDoorsStr =
    isCompact && showDoors && shows?.[0] ? resolveDoors(shows[0]) || doorsOpen : "";

  return (
    <>
      <style jsx>{`
        .poster {
          width: 100%;
          max-height: 100%;
          position: relative;
          overflow: hidden;
          font-family: var(--font-parkinsans), sans-serif;
          background: #0a0a0a;
          container-type: inline-size;
          --pu: 1cqw;
        }
        @media (min-width: 768px) {
          .poster {
            width: auto;
            height: 100%;
            max-width: 100%;
            border-radius: 0;
          }
        }
        .poster-fill,
        .poster-custom {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          z-index: 2;
        }
        .poster-fill {
          object-fit: cover;
          filter: blur(40px) brightness(0.6);
          transform: scale(1.2);
        }
        .poster-custom {
          object-fit: contain;
        }
        .photo-overlay {
          position: absolute;
          left: 0;
          top: 0;
          width: 100%;
          height: 100%;
          background: linear-gradient(
            to right,
            rgba(10, 10, 10, 0.85) 0%,
            rgba(10, 10, 10, 0.65) 15%,
            rgba(10, 10, 10, 0.22) 45%,
            transparent 70%
          );
          z-index: 3;
        }
        .bottom-overlay {
          position: absolute;
          bottom: 0;
          left: 0;
          width: 100%;
          height: 40%;
          background: linear-gradient(
            to top,
            rgba(10, 10, 10, 0.9) 0%,
            rgba(10, 10, 10, 0.75) 25%,
            rgba(10, 10, 10, 0.4) 55%,
            transparent 100%
          );
          z-index: 4;
        }
        .poster-content {
          position: absolute;
          inset: 0;
          z-index: 5;
          display: flex;
          flex-direction: column;
          padding: calc(5 * var(--pu)) calc(5.833 * var(--pu));
          --gap: calc(3.125 * var(--pu));
        }
        .lockup-wrap {
          --lockup-h: calc(2.42 * var(--pu));
          margin-bottom: calc(0.833 * var(--pu));
        }
        .presents {
          font-family: var(--font-space-mono), monospace;
          font-size: calc(2.083 * var(--pu));
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #e0b860;
          margin-bottom: calc(var(--gap) - calc(1.372 * var(--pu)));
          margin-top: calc(var(--gap) - calc(1.675 * var(--pu)));
        }
        .title-block {
          margin-bottom: auto;
        }
        .title-from {
          font-size: calc(5.417 * var(--pu));
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #d4a553;
          line-height: 0.9;
        }
        .title-big {
          font-size: calc(11.76 * var(--pu));
          font-weight: 800;
          line-height: 0.9;
          letter-spacing: -0.01em;
          color: #f0ede6;
          text-transform: uppercase;
          margin-left: calc(-0.417 * var(--pu));
        }
        .title-accent {
          width: calc(13.333 * var(--pu));
          height: calc(0.625 * var(--pu));
          background: linear-gradient(to right, #d4a553, #e0b860);
          margin: calc(1.25 * var(--pu)) 0 calc(var(--gap) - calc(0.755 * var(--pu)));
        }
        .the-concert {
          font-family: var(--font-space-mono), monospace;
          font-size: calc(1.7 * var(--pu));
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #e0b860;
        }
        .tagline-block {
          width: fit-content;
        }
        .venue-img {
          display: block;
          height: calc(22.917 * var(--pu));
          width: auto;
          max-width: calc(45.833 * var(--pu));
          margin: calc(2.917 * var(--pu)) 0 calc(2.083 * var(--pu));
          object-fit: contain;
        }
        .venue-wrap {
          position: relative;
          width: fit-content;
        }
        .venue-guide {
          position: absolute;
          top: calc(2.917 * var(--pu));
          bottom: calc(2.083 * var(--pu));
          left: 0;
          border-left: 2px solid;
          border-right: 2px solid;
          pointer-events: none;
        }
        .theme-topright {
          position: absolute;
          top: calc(5 * var(--pu));
          right: calc(5.833 * var(--pu));
          text-align: right;
          font-family: var(--font-space-mono), monospace;
          font-size: calc(2.083 * var(--pu));
          font-weight: 400;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #f0ede6;
          line-height: 1.6;
          transform: translateY(calc(-0.521 * var(--pu)));
          will-change: transform;
        }
        .details {
          margin-top: auto;
          width: 100%;
        }
        .bottom-left {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: calc(2.083 * var(--pu));
        }
        .detail-value {
          font-size: calc(2.917 * var(--pu));
          font-weight: 500;
          color: #f0ede6;
          letter-spacing: 0.02em;
        }
        .detail-value.date {
          font-size: calc(4.167 * var(--pu));
          font-weight: 700;
          color: #f0ede6;
        }
        .detail-value.date.long {
          font-size: calc(3.75 * var(--pu));
        }
        .detail-value.date.invite {
          font-size: calc(5.417 * var(--pu));
          text-transform: uppercase;
        }
        .bottom-left.three-line .detail-value {
          font-size: calc(2.917 * var(--pu));
        }
        .bottom-left.three-line .detail-value.date {
          font-size: calc(4.583 * var(--pu));
        }
        .bottom-left.three-line .detail-value.date.long {
          font-size: calc(4.167 * var(--pu));
        }
        .bottom-left .detail-value.location {
          font-size: calc(calc(2.917 * var(--pu)) * var(--detail-scale, 1));
          line-height: 1.4;
          white-space: pre-line;
        }

        .fill-in {
          display: inline-block;
          padding: calc(0.35 * var(--pu)) calc(1.25 * var(--pu));
          border-radius: calc(0.833 * var(--pu));
          background: rgba(255, 255, 255, 0.16);
          border: calc(0.125 * var(--pu)) solid rgba(255, 255, 255, 0.45);
          color: rgba(240, 237, 230, 0.8);
          line-height: 1.25;
        }
        .details :global(.tags) {
          font-family: var(--font-space-mono), monospace;
          font-size: calc(2.083 * var(--pu));
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #e0b860;
          line-height: 1;
          display: flex;
          flex-wrap: wrap;
          column-gap: 0.66em;
          row-gap: 0.5em;
        }
        .details :global(.tag) {
          white-space: nowrap;
        }
        .details :global(.tags-separator) {
          margin-left: 0.66em;
          opacity: 0.4;
        }
        .bottom-row {
          display: flex;
          justify-content: space-between;
          align-items: stretch;
        }
        .qr-section {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          justify-content: space-between;
          gap: calc(1.667 * var(--pu));
        }
        .qr-code {
          width: calc(calc(19.167 * var(--pu)) + var(--loc-extra, 0) * calc(2.917 * var(--pu)) * var(--detail-scale, 1) * 1.4);
          height: calc(calc(19.167 * var(--pu)) + var(--loc-extra, 0) * calc(2.917 * var(--pu)) * var(--detail-scale, 1) * 1.4);
        }
        .qr-label {
          font-family: var(--font-space-mono), monospace;
          font-size: calc(2.083 * var(--pu));
          font-weight: 500;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: #f0ede6;
          text-align: center;
          line-height: 1;
        }
        .pamphlet-top {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: calc(3.333 * var(--pu));
          margin-bottom: calc(2.083 * var(--pu));
        }
        .pamphlet-rsvp {
          font-family: var(--font-space-mono), monospace;
          font-size: calc(2.083 * var(--pu));
          font-weight: 500;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #f0ede6;
          line-height: 1;
          white-space: nowrap;
        }
        .pamphlet-rows {
          position: relative;
          display: flex;
          align-items: stretch;
          justify-content: space-between;
          gap: calc(3.75 * var(--pu));
        }
        .pamphlet-shows {
          position: relative;
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        .pamphlet-rows .qr-section {
          justify-content: space-between;
          flex-shrink: 0;
        }
        .pamphlet-rows .qr-code {
          width: calc(19.167 * var(--pu));
          height: calc(19.167 * var(--pu));
        }
        .pamphlet-divider {
          height: calc(0.208 * var(--pu));
          background: rgba(212, 165, 83, 0.18);
          margin: calc(0.729 * var(--pu)) 0;
        }
        .pamphlet-show {
          display: flex;
          flex: 1;
          flex-direction: column;
          justify-content: center;
          gap: calc(calc(1.667 * var(--pu)) * var(--detail-scale, 1));
        }
        .pamphlet-debug-line {
          position: absolute;
          left: 0;
          right: 0;
          border-top: 1px dashed #ef4444;
          pointer-events: none;
          z-index: 10;
        }
        .pamphlet-debug-top {
          top: 0;
        }
        .pamphlet-debug-bottom {
          bottom: 0;
        }
        .pamphlet-debug-right {
          position: absolute;
          top: 0;
          bottom: 0;
          right: 0;
          border-left: 1px dashed #ef4444;
          pointer-events: none;
          z-index: 10;
        }
        .pamphlet-date {
          font-size: calc(calc(4.167 * var(--pu)) * var(--detail-scale, 1));
          font-weight: 700;
          color: #f0ede6;
          letter-spacing: 0;
          line-height: 1.1;
          flex-shrink: 0;
        }
        .pamphlet-detail {
          font-size: calc(calc(2.917 * var(--pu)) * var(--detail-scale, 1));
          font-weight: 500;
          color: #f0ede6;
          letter-spacing: 0.02em;
          line-height: 1.3;
        }
        /* Format-specific tweaks — keep in sync with pamphlet/route.ts */
        .poster[data-format="ig"] .title-big { font-size: calc(12.222 * var(--pu)); }
        .poster[data-format="yt"] .title-from { font-size: calc(3.611 * var(--pu)); }
        .poster[data-format="yt"] .title-big { font-size: calc(10 * var(--pu)); }
        .poster[data-format="yt"] .venue-img { height: calc(16 * var(--pu)); max-width: calc(32 * var(--pu)); margin: calc(2 * var(--pu)) 0 calc(1.5 * var(--pu)); }
        .poster[data-format="yt"] .pamphlet-date { font-size: calc(calc(3.2 * var(--pu)) * var(--detail-scale, 1)); }
        .poster[data-format="yt"] .pamphlet-detail { font-size: calc(calc(2.2 * var(--pu)) * var(--detail-scale, 1)); }
        .poster[data-format="yt"] .qr-label { font-size: calc(1.8 * var(--pu)); }
        .poster[data-format="eb"] .bottom-overlay,
        .poster[data-format="fb"] .bottom-overlay,
        .poster[data-format="fbe"] .bottom-overlay { display: none; }
        .poster[data-format="eb"] .details,
        .poster[data-format="fb"] .details,
        .poster[data-format="fbe"] .details { display: none; }
        .poster[data-format="eb"] .venue-img,
        .poster[data-format="fb"] .venue-img,
        .poster[data-format="fbe"] .venue-img { display: none; }
        .poster[data-format="eb"] .poster-content { padding: calc(3.333 * var(--pu)) calc(3.889 * var(--pu)); }
        .poster[data-format="eb"] .lockup-wrap { --lockup-h: calc(3.056 * var(--pu)); }
        .poster[data-format="eb"] .presents { font-size: calc(1.389 * var(--pu)); margin: calc(1.111 * var(--pu)) 0; }
        .poster[data-format="eb"] .title-from { font-size: calc(3.611 * var(--pu)); }
        .poster[data-format="eb"] .title-big { font-size: calc(10 * var(--pu)); }
        .poster[data-format="eb"] .title-accent { width: calc(8.889 * var(--pu)); height: calc(0.417 * var(--pu)); margin: calc(0.833 * var(--pu)) 0 calc(0.972 * var(--pu)); }
        .poster[data-format="eb"] .the-concert { font-size: calc(1.389 * var(--pu)); }
        .poster[data-format="eb"] .theme-topright { font-size: calc(1.25 * var(--pu)); top: calc(3.333 * var(--pu)); right: calc(3.889 * var(--pu)); }
        .poster[data-format="fbe"] .title-big { font-size: calc(8.75 * var(--pu)); }
        .poster[data-format="fb"] .title-from { font-size: calc(2.927 * var(--pu)); }
        .poster[data-format="fb"] .title-big { font-size: calc(7.317 * var(--pu)); }
        .poster[data-format="fb"] .title-accent { width: calc(7.317 * var(--pu)); height: calc(0.366 * var(--pu)); margin: calc(0.61 * var(--pu)) 0; }
        .poster[data-format="fb"] .the-concert { font-size: calc(1.22 * var(--pu)); }
        .poster[data-format="fb"] .presents { font-size: calc(1.22 * var(--pu)); margin: calc(0.732 * var(--pu)) 0; }
        .poster[data-format="fb"] .theme-topright { font-size: calc(1.22 * var(--pu)); }
        .poster[data-format="fb"] .lockup-wrap { margin-top: auto; }
        .poster[data-format="fb"] .title-block { margin-bottom: 0; }
      `}</style>
      <div
        className="poster"
        data-format={format}
        style={{ aspectRatio, "--detail-scale": scale } as CSSProperties}
      >
        <CqUnit />
        {customSrc ? (
          <>
            <img src={customSrc} alt="" className="poster-fill" />
            <img src={customSrc} alt="" className="poster-custom" />
          </>
        ) : (
          <>
        {bgSrc ? (
          <img
            src={bgSrc}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center",
              zIndex: 1,
            }}
          />
        ) : (
          <Image
            src="/Jan23OpenMicNight-08_Original.jpg"
            alt=""
            fill
            priority
            sizes="(max-width: 768px) 100vw, 50vw"
            style={{ objectFit: "cover", objectPosition: "center", zIndex: 1 }}
          />
        )}
        <div className="photo-overlay" />
        {hideDetails ? null : <div className="bottom-overlay" />}
        <div className="poster-content">
          <div className="theme-topright">
            <div>rap concert for all ages</div>
            <div>by software engineer</div>
            <div>peyt spencer</div>
          </div>
          <div className="lockup-wrap"><Lockup /></div>
          <div className="presents">presents</div>
          <div className="title-block">
            <div className="title-from">From The</div>
            <div className="title-big">Ground</div>
            <div className="title-big" style={{ marginBottom: 0 }}>
              Up
            </div>
            <div className="title-accent" />
            <div
              className="tagline-block"
              ref={taglineRef}
              style={{
                textAlign: taglineAlign as "justify" | "left",
                textAlignLast: taglineAlign as "justify" | "left",
              }}
            >
              {(taglineSuffix || DEFAULT_TAGLINE).split("\n").map((line, i) => (
                <div key={i} className="the-concert">{line}</div>
              ))}
            </div>
            {venueImgSrc && (
              <div
                className="venue-wrap"
                style={centerLogo && taglineW > 0 ? { width: taglineW, display: "flex", justifyContent: "center" } : undefined}
              >
                <img
                  ref={logoRef}
                  src={venueImgSrc}
                  alt=""
                  className="venue-img"
                  data-logo
                  style={{
                    ...(venueImgWidth
                      ? { width: `calc(${(venueImgWidth * 100) / 480} * var(--pu))`, height: "auto", maxWidth: "none" }
                      : {}),
                    ...(venueImgOffsetY
                      ? { transform: `translateY(calc(${(venueImgOffsetY * 100) / 480} * var(--pu)))` }
                      : {}),
                  }}
                />
                {debug && taglineW > 0 && (
                  <div
                    className="venue-guide"
                    style={{
                      width: taglineW,
                      borderColor: reached ? "#22c55e" : "#ef4444",
                    }}
                  />
                )}
              </div>
            )}
          </div>
          {hideDetails ? null : shows ? (
            <div className="details">
              {topRowParts.length > 0 && (
                <div className="pamphlet-top">
                  {renderTags(topRowParts)}
                </div>
              )}
              <div className="pamphlet-rows">
                {debug && <div className="pamphlet-debug-line pamphlet-debug-top" />}
                <div className="pamphlet-shows">
                  {debug && <div className="pamphlet-debug-right" />}
                  {isCompact ? (
                    <div className="pamphlet-show">
                      <div className="pamphlet-date">{compactDateStr}</div>
                      {compactDoorsStr && (
                        <div className="pamphlet-detail">{compactDoorsStr}</div>
                      )}
                    </div>
                  ) : (
                    shows.map((s, i) => {
                      const dateStr = resolveDate(s);
                      const locStr = resolveLoc(s);
                      const doorsStr = showDoors ? resolveDoors(s) : "";
                      return (
                        <Fragment key={i}>
                          {i > 0 && <div className="pamphlet-divider" />}
                          <div className="pamphlet-show">
                            {dateStr && <div className="pamphlet-date">{dateStr}</div>}
                            {locStr && <div className="pamphlet-detail">{locStr}</div>}
                            {doorsStr && <div className="pamphlet-detail">{doorsStr}</div>}
                          </div>
                        </Fragment>
                      );
                    })
                  )}
                </div>
                <div
                  className="qr-section"
                  style={!pinTopRsvp ? { justifyContent: "flex-end" } : undefined}
                >
                  {rsvpLabel && (
                    <div className="qr-label" ref={qrLabelRef}>
                      {rsvpLabel}
                    </div>
                  )}
                  {showQr && (
                    <img
                      src={`/api/qr?d=${encodeURIComponent("/rsvp")}`}
                      alt="QR Code"
                      className="qr-code"
                      style={qrLabelW ? { width: qrLabelW, height: qrLabelW } : undefined}
                    />
                  )}
                </div>
                {debug && <div className="pamphlet-debug-line pamphlet-debug-bottom" />}
              </div>
            </div>
          ) : date || preview ? (
            <div className="details">
              <div
                className="bottom-row"
                style={{ "--loc-extra": locationExtraLines(loc.label) } as CSSProperties}
              >
                <div className={`bottom-left${tagsList.length ? "" : " three-line"}`}>
                  {tagsList.length > 0 && renderTags(tagsList)}
                  <div className={`detail-value date${longDate ? " long" : ""}`}>{dateText}</div>
                  {hasLocation ? (
                    <div className="detail-value location">
                      {loc.label ?? (
                        <>
                          {loc.prefix}
                          <span className="whitespace-nowrap">{loc.cityRegion}</span>
                        </>
                      )}
                    </div>
                  ) : invite ? (
                    <div className="detail-value location">
                      <span className="fill-in">Venue or address</span>
                    </div>
                  ) : null}
                  {(!preview || doorTime) && (
                    <div className="detail-value">
                      {invite ? (
                        <>
                          Doors open at <span className={preview ? undefined : "fill-in"}>{doorTime || "7PM"}</span>
                        </>
                      ) : (
                        doorsOpen || getDoorLabel({ doorLabel, doorTime })
                      )}
                    </div>
                  )}
                </div>
                {showQr && (
                  <div className="qr-section">
                    <div className="qr-label">peytspencer.com/rsvp</div>
                    <img
                      src={`/api/qr?d=${encodeURIComponent(slug ? `/rsvp/${slug}` : "/rsvp")}`}
                      alt="QR Code"
                      className="qr-code"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : invite ? (
            <div className="details">
              <div className="detail-value date invite">{INVITE_HEADLINE}</div>
            </div>
          ) : null}
        </div>
          </>
        )}
      </div>
    </>
  );
}

export default memo(Poster);
