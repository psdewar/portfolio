"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { CaretRightIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { ColorSwatches, SizeGrid, TEE_DEFAULT_SIZE } from "./TeePickers";
import { useTeeCheckout } from "./useTeeCheckout";
import PaymentOptions, { venmoPayUrl } from "./PaymentOptions";
import TeeBuyBar, { SOLD_OUT_BUTTON, SOLD_OUT_LABEL } from "./TeeBuyBar";
import { feeCents } from "../lib/fees";
import { EXHIBIT_STORY } from "../data/exhibit-psd";

const EmbeddedTeeCheckout = dynamic(() => import("./EmbeddedTeeCheckout"), {
  ssr: false,
});

const PRODUCT_ID = "tee-exhibit-psd";
const INK = "#b02b1e";
const PRICE = "30";

const COLORS = [
  { id: "white", name: "White", hex: "#f2f0ea", soldOut: false },
  { id: "black", name: "Black", hex: "#141414", soldOut: true },
] as const;

const SIZES = ["S", "M", "L"] as const;

const CARD_FEE_NOTE = `$${(feeCents(Number(PRICE) * 100) / 100).toFixed(2)} processing fee with card`;

// Same shadow as the name labels on the show posters: readable on a photo without tinting it.
const PHOTO_TEXT_SHADOW = "0 1px 2px rgba(0,0,0,.95), 0 0 4px rgba(0,0,0,.85), 0 0 14px rgba(0,0,0,.75)";

function Caption({ title, place }: { title: string; place: string }) {
  return (
    <div
      className="pointer-events-none absolute left-4 top-3 z-10 text-[#f0ede6] sm:left-6 lg:top-5"
      style={{ textShadow: PHOTO_TEXT_SHADOW }}
    >
      <p className="text-base font-semibold leading-tight lg:text-xl">{title}</p>
      <p className="mt-0.5 text-sm font-medium lg:text-base">{place}</p>
    </div>
  );
}

function LudgerPhoto({ alt, sizes, crop }: { alt: string; sizes: string; crop: string }) {
  return (
    <Image
      src="/images/merch/lu-psd-merch.JPG"
      alt={alt}
      fill
      loading="eager"
      sizes={sizes}
      className={`object-cover object-bottom ${crop}`}
    />
  );
}

export function ExhibitPsdContent({
  section,
  embedded = true,
  onCrossSell,
  initialColor,
  syncUrl = false,
}: {
  section?: "media" | "controls";
  embedded?: boolean;
  onCrossSell?: () => void;
  initialColor?: string;
  syncUrl?: boolean;
} = {}) {
  const [storyOpen, setStoryOpen] = useState(false);
  const [closeOverText, setCloseOverText] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const storyTextRef = useRef<HTMLParagraphElement>(null);
  const {
    colorId,
    size,
    sizeLabel,
    loading,
    error,
    showCheckout,
    selectColor,
    setSize,
    startCard,
    trackCheckout,
    closeCheckout,
  } = useTeeCheckout({
    productId: PRODUCT_ID,
    colors: COLORS,
    sizes: SIZES,
    defaultSize: TEE_DEFAULT_SIZE,
    embedded,
    event: "checkout_initiated",
    errorText: "Something went wrong starting checkout. Please try again.",
    initialColorId: initialColor,
    urlParam: syncUrl ? "color" : undefined,
  });

  // Phones scroll the page itself; desktop scrolls the story inside the picture's square.
  const toggleStory = (open: boolean) => {
    if (!open) videoRef.current?.pause();
    scrollRef.current?.scrollTo(0, 0);
    if (!window.matchMedia("(min-width: 1024px)").matches) window.scrollTo(0, 0);
    setCloseOverText(false);
    setStoryOpen(open);
  };

  useEffect(() => {
    if (!storyOpen) return;
    const update = () => {
      const text = storyTextRef.current?.getBoundingClientRect();
      const close = closeRef.current?.getBoundingClientRect();
      if (!text || !close) return;
      const y = close.top + close.height / 2;
      setCloseOverText(y > text.top && y < text.bottom);
    };
    document.addEventListener("scroll", update, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", update, { capture: true });
  }, [storyOpen]);

  if (section === "media") {
    const white = colorId === "white";
    return (
      <div
        className={`relative flex w-full flex-col lg:h-full lg:min-h-60 lg:overflow-hidden lg:rounded-2xl ${
          storyOpen ? "" : "h-full overflow-hidden"
        }`}
      >
        <button
          type="button"
          onClick={() => toggleStory(true)}
          aria-expanded={storyOpen}
          className={`group min-h-0 w-full flex-1 flex-col text-left lg:flex ${storyOpen ? "hidden" : "flex"}`}
        >
          <span className="flex h-16 w-full shrink-0 items-center gap-3 border-t border-gray-200/50 bg-stone-100 dark:border-line/50 lg:border-t-0 pr-3 text-base font-medium leading-tight text-stone-900 transition-colors group-hover:bg-stone-200 dark:bg-page dark:text-white dark:group-hover:bg-surface">
            <span className="relative h-full w-28 shrink-0 overflow-hidden">
              <LudgerPhoto alt="" sizes="190px" crop="origin-[47%_70%] scale-[1.64]" />
            </span>
            Read the story
            <CaretRightIcon size={18} weight="bold" className="ml-auto shrink-0" />
          </span>
          <span className="relative block min-h-0 w-full flex-1 overflow-hidden bg-neutral-900">
            <Image
              src="/images/merch/exhibit-psd-merch.JPG"
              alt={`Exhibit PSD tee in ${white ? "White" : "Black"}, folded to show the print`}
              fill
              priority
              sizes="(min-width: 1024px) 80vw, 130vw"
              className={`scale-[1.35] object-cover transition-all duration-500 ease-out motion-reduce:transition-none ${
                white ? "origin-[0%_24%] object-[0%_35%]" : "origin-[100%_100%] object-[100%_75%]"
              }`}
            />
          </span>
        </button>
        <div
          role="region"
          aria-label="The Exhibit PSD story"
          className={`z-10 bg-white dark:bg-page lg:absolute lg:inset-0 lg:transition-[transform,visibility] lg:duration-300 lg:ease-out ${
            storyOpen ? "relative" : "invisible absolute inset-0 translate-x-full"
          }`}
        >
          <div className="sticky top-[var(--header-h,65px)] z-20 h-0 lg:top-0">
          <button
            ref={closeRef}
            type="button"
            aria-label="Close the story"
            onClick={() => toggleStory(false)}
            className={`absolute right-0 top-0 z-20 flex h-12 w-12 items-center justify-center ${
              closeOverText
                ? "text-stone-900 dark:text-white"
                : "text-[#f0ede6] [filter:drop-shadow(0_1px_2px_rgba(0,0,0,.95))_drop-shadow(0_0_6px_rgba(0,0,0,.75))]"
            }`}
          >
            <XIcon size={22} weight="bold" />
          </button>
          </div>
          <div
            ref={scrollRef}
            className="lg:h-full lg:overflow-y-auto"
          >
            <section>
              <div className="relative overflow-hidden pt-[58%]">
                <Caption title="With the homie Ludger" place="Los Angeles, CA · 2018" />
                <LudgerPhoto
                  alt="Wearing the black Exhibit PSD tee with the homie Ludger in Los Angeles"
                  sizes="(min-width: 1024px) 80vw, 130vw"
                  crop="origin-[38%_100%] scale-[1.12]"
                />
              </div>
              <p ref={storyTextRef} className="py-5 pl-4 pr-12 text-base leading-relaxed text-stone-800 dark:text-neutral-200 sm:pl-6 lg:text-lg lg:leading-relaxed">
                {EXHIBIT_STORY}
              </p>
            </section>
            <section>
              <div className="relative bg-neutral-900 pt-[100%]">
                {!videoStarted && (
                  <Caption title="Live with the band at High Dive" place="Gainesville, FL · 2015" />
                )}
                <video
                  ref={videoRef}
                  src="https://assets.peytspencer.com/videos/exhibit-psd-live.mp4"
                  className="absolute inset-0 h-full w-full object-cover object-[center_20%]"
                  preload="none"
                  controls
                  playsInline
                />
                {!videoStarted && (
                  <button
                    type="button"
                    aria-label="Play the live video"
                    onClick={() => {
                      setVideoStarted(true);
                      videoRef.current?.play();
                    }}
                    className="absolute inset-0"
                  >
                    <Image
                      src="/images/covers/exhibit-psd-live-cover.jpg"
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 60vw, 100vw"
                      className="object-cover object-[center_20%]"
                    />
                    <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white">
                      <PlayIcon size={26} weight="fill" />
                    </span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  const color = COLORS.find((c) => c.id === colorId) ?? COLORS[0];
  const colorName = color.name;
  const venmoUrl = venmoPayUrl(
    PRICE,
    `Exhibit PSD tee ${size} ${colorName}`,
  );

  return (
    <div
      className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6"
    >
      {showCheckout && (
        <EmbeddedTeeCheckout
          productId={PRODUCT_ID}
          color={colorId}
          size={sizeLabel}
          onClose={closeCheckout}
          accent={INK}
          accentText="#ffffff"
          confirmation="Your Exhibit PSD tee is reserved for the next show. Confirmation is in your inbox."
          crossSellLabel="Get the Patience tee too"
          onCrossSell={
            onCrossSell &&
            (() => {
              closeCheckout();
              onCrossSell();
            })
          }
        />
      )}
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <ColorSwatches
            className="underlg:row-start-3"
            colors={COLORS}
            value={colorId}
            accent={INK}
            onChange={selectColor}
          />
          <SizeGrid
            className="underlg:row-start-4"
            sizes={SIZES}
            value={size}
            activeHex={INK}
            disabled={color.soldOut}
            onChange={setSize}
          />
        </div>
        <div className="hidden lg:block lg:[&_.payment-options]:-mb-3">
          {color.soldOut ? (
            <button type="button" disabled className={`${SOLD_OUT_BUTTON} mb-3`}>
              {SOLD_OUT_LABEL}
            </button>
          ) : (
            <PaymentOptions
              venmoUrl={venmoUrl}
              onCard={startCard}
              cardLoading={loading}
              cardNetCents={Number(PRICE) * 100}
              zelleNote={`Exhibit PSD tee ${size} ${colorName}`}
              onSelect={(method) => method !== "zelle" && trackCheckout(method)}
            />
          )}
        </div>
        {error && <p className="mt-3 hidden text-sm text-red-500 lg:block">{error}</p>}
      </div>
      {!color.soldOut && (
        <p className="hidden lg:block text-[10px] uppercase tracking-[0.14em] text-stone-500 dark:text-neutral-400 lgtall:text-xs">{CARD_FEE_NOTE}</p>
      )}
      <TeeBuyBar
        price={PRICE}
        label={`Exhibit PSD Tee · ${colorName}, ${sizeLabel}`}
        cardNote={CARD_FEE_NOTE}
        soldOut={color.soldOut}
        accent={INK}
        accentText="#ffffff"
        venmoUrl={venmoUrl}
        zelleNote={`Exhibit PSD tee ${size} ${colorName}`}
        onCard={startCard}
        cardLoading={loading}
        error={error}
        checkoutOpen={showCheckout}
        onSelect={(method) => method !== "zelle" && trackCheckout(method)}
      />
    </div>
  );
}
