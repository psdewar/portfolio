"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import {
  ColorSwatches,
  SizeGrid,
  TEE_COLORS,
  TEE_DEFAULT_SIZE,
  TEE_SIZES,
} from "./TeePickers";
import { useTeeCheckout } from "./useTeeCheckout";
import PaymentOptions, { venmoPayUrl } from "./PaymentOptions";
import TeeBuyBar from "./TeeBuyBar";

const EmbeddedTeeCheckout = dynamic(() => import("./EmbeddedTeeCheckout"), {
  ssr: false,
});

const PRODUCT_ID = "tee-patience";
const GOLD = "#c59d57";
const PRICE = "45";

const COLORS = TEE_COLORS.map((c) => ({
  ...c,
  image: `/images/merch/patience-${c.id}.jpeg`,
}));

const SIZES = TEE_SIZES;

export function ShopContent({
  embedded = false,
  section,
  onCrossSell,
  initialColor,
  syncUrl = false,
}: {
  embedded?: boolean;
  section?: "media" | "controls";
  onCrossSell?: () => void;
  initialColor?: string;
  syncUrl?: boolean;
} = {}) {
  const {
    colorId,
    prevColorId,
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

  const color = COLORS.find((c) => c.id === colorId) ?? COLORS[0];

  if (section === "media") {
    return (
      <div
        className="relative h-full w-full overflow-hidden bg-white lg:min-h-60 lg:rounded-2xl lg:border lg:border-neutral-200 dark:lg:border-line"
      >
        {COLORS.map((c) => {
          const active = c.id === colorId;
          const beneath = c.id === prevColorId && !active;
          return (
            <Image
              key={c.id}
              src={c.image}
              alt={active ? `All I Need Is Patience tee in ${c.name}` : ""}
              aria-hidden={!active}
              fill
              priority
              sizes="(min-width: 1024px) 60vw, 100vw"
              className={`object-contain scale-[1.14] transition-opacity duration-300 ease-out ${
                active
                  ? "z-20 opacity-100"
                  : beneath
                    ? "z-10 opacity-100"
                    : "z-0 opacity-0"
              }`}
            />
          );
        })}
      </div>
    );
  }

  if (section === "controls") {
    const venmoUrl = venmoPayUrl(
      PRICE,
      `Patience tee ${size} ${color.name}`,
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
            crossSellLabel="Get the Exhibit PSD tee too"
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
              accent={GOLD}
              onChange={selectColor}
            />
            <SizeGrid
              className="underlg:row-start-4"
              sizes={SIZES}
              value={size}
              activeHex={color.hex}
              activeRing={GOLD}
              onChange={setSize}
            />
          </div>
          <div className="hidden lg:block lg:[&_.payment-options]:-mb-3">
            <PaymentOptions
              venmoUrl={venmoUrl}
              onCard={startCard}
              cardLoading={loading}
              cardNoFees
              cardNetCents={Number(PRICE) * 100}
              zelleNote={`Patience tee ${size} ${color.name}`}
              onSelect={(method) => method !== "zelle" && trackCheckout(method)}
            />
          </div>
          {error && <p className="mt-3 hidden text-sm text-red-500 lg:block">{error}</p>}
        </div>
        <TeeBuyBar
          price={PRICE}
          label={`Patience Tee · ${color.name}, ${sizeLabel}`}
          accent={GOLD}
          accentText="#0a0a0a"
          venmoUrl={venmoUrl}
          zelleNote={`Patience tee ${size} ${color.name}`}
          cardNoFees
          onCard={startCard}
          cardLoading={loading}
          error={error}
          checkoutOpen={showCheckout}
          onSelect={(method) => method !== "zelle" && trackCheckout(method)}
        />
      </div>
    );
  }

  return null;
}
