"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { ACCENT_FOCUS_WITHIN } from "../../book/book-tokens";
import { formatLongDate } from "../../lib/dates";
import { DOOR_TIMES } from "../../lib/door-times";
import { useGoogleMaps, createAutocomplete, type PlaceResult } from "../../lib/maps";
import { parseTypedLocation, resolveLocation, type LocationFields } from "../../lib/location";
import { openPicker } from "../../lib/open-picker";
import { Field, FIELD, LABEL } from "./fields";

const VENUE_PLACEHOLDER = "Cafe Zoe, Menlo Park, CA";

// Google Places picker for the venue. `onChange` reports the picked place, or the typed text parsed best-effort.
export function useVenuePicker({
  enabled = true,
  onChange,
  placeholder = VENUE_PLACEHOLDER,
}: { enabled?: boolean; onChange?: (loc: LocationFields) => void; placeholder?: string } = {}) {
  const [place, setPlace] = useState<PlaceResult>({ venue: "", address: "", city: "", region: "", country: "US" });
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const mapsReady = useGoogleMaps(near);
  const notify = useRef(onChange);
  notify.current = onChange;

  // Maps is heavy, so it loads once the field is within a screen of the viewport or focused.
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const load = () => setNear(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && load(), { rootMargin: "600px" });
    io.observe(el);
    el.addEventListener("focusin", load);
    return () => {
      io.disconnect();
      el.removeEventListener("focusin", load);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !mapsReady || !ref.current) return;
    const input = createAutocomplete(
      ref.current,
      (r) => {
        setPlace(r);
        input.value = [r.venue, r.city, r.region].filter(Boolean).join(", ");
        notify.current?.(r);
      },
      { inputClassName: FIELD },
    );
    input.placeholder = placeholder;
    input.addEventListener("input", () => {
      setPlace((p) => ({ ...p, city: "", region: "" }));
      const text = input.value.trim();
      notify.current?.(parseTypedLocation(text) ?? { venue: "", address: "", city: text, region: "" });
    });
  }, [enabled, mapsReady]);

  // Typing without picking a suggestion still counts: the typed text is parsed as the location.
  const resolve = () => resolveLocation(place, ref.current?.querySelector("input")?.value ?? "");
  return { place, ref, resolve };
}

export function VenueField({
  pickerRef,
  placeholder = VENUE_PLACEHOLDER,
}: {
  pickerRef: RefObject<HTMLDivElement>;
  placeholder?: string;
}) {
  return (
    <Field label="Venue or address">
      <div ref={pickerRef}>
        <input type="text" placeholder={placeholder} className={FIELD} />
      </div>
    </Field>
  );
}

const pickerFieldClass = (filled: boolean) =>
  `${FIELD} ${ACCENT_FOCUS_WITHIN} ${filled ? "" : "text-gray-400"}`;

// Native date input hidden over a styled field showing the long-form date.
export function DatePicker({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="group relative">
      <p aria-hidden="true" className={pickerFieldClass(!!value)}>
        {value ? formatLongDate(value) : "Pick a date"}
      </p>
      <input
        type="date"
        value={value}
        min={today}
        onChange={(e) => {
          const val = e.target.value;
          if (val && val < today) return;
          onChange(val);
        }}
        onClick={(e) => openPicker(e.currentTarget)}
        aria-label={ariaLabel}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus:outline-none"
      />
    </div>
  );
}

export function DoorTimePicker({
  value,
  onChange,
  ariaLabel = "Doors open",
  isBlocked,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel?: string;
  isBlocked?: (t: string) => boolean;
}) {
  return (
    <div className="group relative">
      <p aria-hidden="true" className={`${pickerFieldClass(!!value)} flex items-center justify-between gap-2`}>
        <span className="min-w-0 truncate whitespace-nowrap">{value || "Pick a time"}</span>
        <CaretDownIcon size={14} className="shrink-0 text-gray-400" />
      </p>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus:outline-none"
      >
        <option value="" disabled>
          Pick a time
        </option>
        {DOOR_TIMES.map((t) => (
          <option key={t} value={t} disabled={isBlocked?.(t)}>
            {t}
          </option>
        ))}
      </select>
    </div>
  );
}

export function DateDoorFields({
  date,
  onDate,
  doorTime,
  onDoorTime,
  isBlocked,
  hint,
  rowRef,
}: {
  date: string;
  onDate: (v: string) => void;
  doorTime: string;
  onDoorTime: (v: string) => void;
  isBlocked?: (t: string) => boolean;
  hint?: string;
  rowRef?: RefObject<HTMLDivElement>;
}) {
  return (
    <div>
      <div ref={rowRef} className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <span className={`mb-1 block ${LABEL}`}>Date</span>
          <DatePicker value={date} onChange={onDate} ariaLabel="Event date" />
        </div>
        <div className="min-w-0">
          <span className={`mb-1 block ${LABEL}`}>Doors open</span>
          <DoorTimePicker value={doorTime} onChange={onDoorTime} isBlocked={isBlocked} />
        </div>
      </div>
      {hint && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  );
}
