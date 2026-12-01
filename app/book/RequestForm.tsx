"use client";

import { useRef, useState, type FormEvent } from "react";
import { ACCENT_TEXT, BOOK_CTA, PAYMENT_OPTIONS, SUBMIT_LABEL } from "./book-tokens";
import { usePreview } from "./PosterPreview";
import HonorariumTip from "./HonorariumTip";
import { requestBooking } from "./actions";
import { COVER_ITEMS } from "../lib/sponsor";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  LABEL,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";
import { DateDoorFields, DatePicker, DoorTimePicker, VenueField, useVenuePicker } from "../components/booking/PlaceDateFields";

const VENUE_PLACEHOLDER = "Magdalene Carney Institute, West Palm Beach, FL";
const MAX_OTHER_DATES = 3;

export default function RequestForm() {
  const [contact, setContact] = useState<Contact>({ name: "", email: "", phone: "" });
  const { organization, setOrganization, setLocation, date, setDate, doorTime, setDoorTime, otherDates, setOtherDates } = usePreview();
  const venue = useVenuePicker({ onChange: setLocation, placeholder: VENUE_PLACEHOLDER });
  const [agreed, setAgreed] = useState(true);
  const [payment, setPayment] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const lock = useRef(false);
  const toggle = (item: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (!next.delete(item)) next.add(item);
      return next;
    });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    if (!agreed) return setError("Check this to send your request.");
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    const resolved = venue.resolve();
    if (resolved.loc === null) return setError(resolved.error);
    if (!date || !doorTime) return setError("Pick a date and door time.");
    if (!payment) return setError("Choose how the concert will be paid for.");
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const res = await requestBooking({
        ...contact,
        organization,
        venue: resolved.loc.venue || "",
        address: resolved.loc.address || "",
        city: resolved.loc.city || "",
        region: resolved.loc.region || "",
        date,
        doorTime,
        agreed,
        payment,
        otherDates: otherDates.filter((o) => o.date).map((o) => ({ date: o.date, ...(o.doors && { doors: o.doors }) })),
        website,
        items: [...checked],
      });
      if (res.ok) setSent(true);
      else setError(res.error);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
      lock.current = false;
    }
  }

  if (sent) {
    return (
      <p role="status" className="text-xl font-semibold text-gray-900 dark:text-white">
        Request sent. I&apos;ll call you soon.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{BOOK_CTA}</h2>
      <label className="flex min-h-11 w-full cursor-pointer items-center gap-2 py-1 text-base text-neutral-700 dark:text-neutral-300">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-blue-600"
        />
        “I agree to spread the word and arrange the venue space.”
      </label>
      <ContactFields value={contact} onChange={setContact} />
      <Field label="Organization (optional)">
        <input
          name="organization"
          autoComplete="organization"
          value={organization}
          onChange={(e) => setOrganization(e.target.value)}
          className={FIELD}
        />
      </Field>
      <VenueField pickerRef={venue.ref} placeholder={VENUE_PLACEHOLDER} />
      <DateDoorFields date={date} onDate={setDate} doorTime={doorTime} onDoorTime={setDoorTime} />
      <div className="grid justify-items-start gap-3">
        {otherDates.map((o, i) => (
          <div key={i} className="grid w-full justify-items-start gap-1">
            <div className="grid w-full grid-cols-2 gap-4">
              <div className="min-w-0">
                <span className={`mb-1 block ${LABEL}`}>Other date {i + 1}</span>
                <DatePicker
                  value={o.date}
                  ariaLabel={`Other date ${i + 1}`}
                  onChange={(v) => setOtherDates((prev) => prev.map((x, j) => (j === i ? { ...x, date: v } : x)))}
                />
              </div>
              <div className="min-w-0">
                <span className={`mb-1 block ${LABEL}`}>Doors open</span>
                <DoorTimePicker
                  value={o.doors}
                  ariaLabel={`Doors open, other date ${i + 1}`}
                  onChange={(v) => setOtherDates((prev) => prev.map((x, j) => (j === i ? { ...x, doors: v } : x)))}
                />
              </div>
            </div>
            <button
              type="button"
              aria-label={`Remove date ${i + 1}`}
              onClick={() => setOtherDates((prev) => prev.filter((_, j) => j !== i))}
              className={`min-h-11 text-left text-base font-medium ${ACCENT_TEXT} hover:underline`}
            >
              Remove
            </button>
          </div>
        ))}
        {otherDates.length < MAX_OTHER_DATES && (
          <button
            type="button"
            onClick={() => setOtherDates((prev) => [...prev, { date: "", doors: "" }])}
            className={`min-h-11 text-left text-base font-medium ${ACCENT_TEXT} hover:underline`}
          >
            Add another date and time
          </button>
        )}
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <fieldset>
        <legend className="mb-1 text-lg font-semibold text-gray-900 dark:text-white">How will the concert be paid for?</legend>
        {PAYMENT_OPTIONS.map((o) => (
          <label
            key={o.value}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 py-1 text-base text-neutral-700 dark:text-neutral-300"
          >
            <input
              type="radio"
              name="payment"
              value={o.value}
              checked={payment === o.value}
              onChange={() => setPayment(o.value)}
              className="h-5 w-5 shrink-0 accent-blue-600"
            />
            {o.value === "honorarium" ? (
              <span>
                {o.label.replace(/honorarium$/i, "")}
                <HonorariumTip />
              </span>
            ) : (
              o.label
            )}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-1 text-lg font-semibold text-gray-900 dark:text-white">You can also cover</legend>
        {COVER_ITEMS.map((item) => (
          <label
            key={item}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 py-1 text-base text-neutral-700 dark:text-neutral-300"
          >
            <input
              type="checkbox"
              checked={checked.has(item)}
              onChange={() => toggle(item)}
              className="h-5 w-5 shrink-0 accent-blue-600"
            />
            {item}
          </label>
        ))}
      </fieldset>
      <div>
        <SubmitButton type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : SUBMIT_LABEL}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I bring my own equipment, and setup is under 30 minutes. The concert itself is an hour, then I stay to meet everyone, take photos, and clean up. Plan on about 2.5 hours start to finish.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
