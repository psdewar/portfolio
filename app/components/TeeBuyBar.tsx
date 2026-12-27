"use client";

import { useState } from "react";
import PaymentModal from "./PaymentModal";

export const SOLD_OUT_LABEL = "Sold out";
export const SOLD_OUT_BUTTON =
  "min-h-12 w-full cursor-not-allowed rounded-btn bg-stone-200 px-4 text-lg font-semibold text-stone-600 dark:bg-white/10 dark:text-neutral-300";

export default function TeeBuyBar({
  price,
  label,
  soldOut = false,
  accent,
  accentText,
  checkoutOpen,
  onCard,
  ...payment
}: {
  price: string;
  label: string;
  soldOut?: boolean;
  accent: string;
  accentText: string;
  checkoutOpen: boolean;
  onCard: () => void;
} & Pick<
  React.ComponentProps<typeof PaymentModal>,
  "venmoUrl" | "cardNote" | "zelleNote" | "cardNoFees" | "cardLoading" | "error" | "onSelect"
>) {
  const [payOpen, setPayOpen] = useState(false);
  if (payOpen && checkoutOpen) setPayOpen(false);

  return (
    <>
      <div className="row-start-5 lg:hidden">
        <button
          type="button"
          disabled={soldOut}
          onClick={() => !checkoutOpen && setPayOpen(true)}
          className={soldOut ? SOLD_OUT_BUTTON : "min-h-12 w-full rounded-btn px-4 text-lg font-semibold"}
          style={soldOut ? undefined : { backgroundColor: accent, color: accentText }}
        >
          {soldOut ? SOLD_OUT_LABEL : `Buy for $${price}`}
        </button>
      </div>
      {payOpen && (
        <PaymentModal
          amount={`$${price}`}
          label={label}
          cardNetCents={Number(price) * 100}
          onCard={onCard}
          onClose={() => setPayOpen(false)}
          {...payment}
        />
      )}
    </>
  );
}
