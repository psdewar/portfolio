import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { FormError } from "../components/booking/fields";
import { ACCENT_LINK, ACCENT_OUTLINE } from "./book-tokens";
import { CORE_ITEMS, COVER_ITEMS, HONORARIUM_ITEM, TICKET_SALES_ITEM } from "../lib/sponsor";

// What the agreement checkbox stands for: the first two core items (poster, venue space).
export const AGREEMENT_ITEMS = CORE_ITEMS.slice(0, 2);
export const TABLE_ITEM = CORE_ITEMS[2];
// Display label only; TABLE_ITEM stays the stored value.
export const TABLE_LABEL = "Merch sales and donations";
export const PAID_ITEMS = [HONORARIUM_ITEM, TICKET_SALES_ITEM];
export const VENUE_PLACEHOLDER = "Magdalene Carney Institute, West Palm Beach, FL";

const ROW = "flex min-h-11 w-full cursor-pointer items-center gap-2 py-1 text-base text-neutral-700 dark:text-neutral-300";
const BOX = `book-check h-5 w-5 shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ACCENT_OUTLINE}`;
const LEGEND = "mb-1 text-lg font-semibold text-gray-900 dark:text-white";
const PARA = "mt-3 text-gray-600 dark:text-gray-300";

export function toggleIn(set: Dispatch<SetStateAction<Set<string>>>) {
  return (item: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (!next.delete(item)) next.add(item);
      return next;
    });
}

export const AGREE_ERROR = "Tick the box above to book the concert.";

export function focusAgreement(input: HTMLInputElement | null) {
  if (!input) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  input.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  input.focus({ preventScroll: true });
}

export function AgreementCheckbox({ checked, onChange, inputRef, error }: { checked: boolean; onChange: (v: boolean) => void; inputRef: RefObject<HTMLInputElement>; error: string }) {
  return (
    <div>
      <label className="flex w-full cursor-pointer items-start gap-2 text-gray-600 dark:text-gray-300">
        <input ref={inputRef} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className={`${BOX} mt-0.5`} />
        <span>
          Think of it as a get-together, not a big production. <span className="font-medium text-gray-900 dark:text-white">You find a venue and spread the word</span>, and I'll handle the rest: 30 minutes to set up, an hour of music, then an hour to connect, take photos, and clean up.
        </span>
      </label>
      {error === AGREE_ERROR && <FormError>{error}</FormError>}
    </div>
  );
}

export function TableCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={ROW}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className={BOX} />
      {TABLE_LABEL}
    </label>
  );
}

function CheckList({ legend, items, checked, onToggle, children }: { legend: string; items: string[]; checked: Set<string>; onToggle: (item: string) => void; children?: ReactNode }) {
  return (
    <fieldset>
      <legend className={LEGEND}>{legend}</legend>
      {items.map((item) => (
        <label key={item} className={ROW}>
          <input type="checkbox" checked={checked.has(item)} onChange={() => onToggle(item)} className={BOX} />
          {item}
        </label>
      ))}
      {children}
    </fieldset>
  );
}

export function PaymentFields({ table, onTable, ...props }: { checked: Set<string>; onToggle: (item: string) => void; table: boolean; onTable: (v: boolean) => void }) {
  return (
    <CheckList legend="How will the concert be paid for?" items={PAID_ITEMS} {...props}>
      <TableCheckbox checked={table} onChange={onTable} />
    </CheckList>
  );
}

export function CoverFields(props: { checked: Set<string>; onToggle: (item: string) => void }) {
  return <CheckList legend="You can also cover" items={COVER_ITEMS} {...props} />;
}

export function PublishNote() {
  return (
    <p className={PARA}>
      Booking publishes your concert on{" "}
      <a href="/rsvp" target="_blank" rel="noopener noreferrer" className={`${ACCENT_LINK} underline`}>
        peytspencer.com/rsvp
      </a>{" "}
      and Eventbrite.
    </p>
  );
}
