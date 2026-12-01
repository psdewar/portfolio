"use client";

import { useRef, useState, type FormEvent } from "react";
import { BOOK_CTA } from "./book-tokens";
import { usePreview } from "./PosterPreview";
import { requestBooking } from "./actions";
import ContributionChecklist from "../components/ContributionChecklist";
import { HONORARIUM_ITEM } from "../lib/sponsor";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  HourNote,
  LABEL,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";
import { DateDoorFields, DatePicker, VenueField, useVenuePicker } from "../components/booking/PlaceDateFields";

const MAX_OTHER_DATES = 3;

export default function RequestForm({ itemLimit }: { itemLimit: number }) {
  const [contact, setContact] = useState<Contact>({ name: "", email: "", phone: "" });
  const { organization, setOrganization, setLocation, date, setDate, doorTime, setDoorTime } = usePreview();
  const venue = useVenuePicker({ onChange: setLocation });
  const [otherDates, setOtherDates] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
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
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    const resolved = venue.resolve();
    if (resolved.loc === null) return setError(resolved.error);
    if (!date || !doorTime) return setError("Pick a date and door time.");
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
        otherDates: otherDates.filter(Boolean),
        notes,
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
        You&apos;re booked in. I&apos;ll call you to talk through dates and fees.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <HourNote />
      <ContactFields value={contact} onChange={setContact} />
      <Field label="Organization">
        <input
          name="organization"
          autoComplete="organization"
          required
          value={organization}
          onChange={(e) => setOrganization(e.target.value)}
          className={FIELD}
        />
      </Field>
      <VenueField pickerRef={venue.ref} />
      <DateDoorFields date={date} onDate={setDate} doorTime={doorTime} onDoorTime={setDoorTime} />
      <div className="grid justify-items-start gap-3">
        {otherDates.map((d, i) => (
          <div key={i} className="flex w-full items-end gap-3">
            <div className="min-w-0 flex-1">
              <span className={`mb-1 block ${LABEL}`}>Other date {i + 1}</span>
              <DatePicker
                value={d}
                ariaLabel={`Other date ${i + 1}`}
                onChange={(v) => setOtherDates((prev) => prev.map((x, j) => (j === i ? v : x)))}
              />
            </div>
            <button
              type="button"
              aria-label={`Remove date ${i + 1}`}
              onClick={() => setOtherDates((prev) => prev.filter((_, j) => j !== i))}
              className="min-h-11 min-w-11 px-2 text-left text-base font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Remove
            </button>
          </div>
        ))}
        {otherDates.length < MAX_OTHER_DATES && (
          <button
            type="button"
            onClick={() => setOtherDates((prev) => [...prev, ""])}
            className="min-h-11 text-left text-base font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Add another date
          </button>
        )}
      </div>
      <div>
        <Field label="Anything else (optional)">
          <textarea name="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={FIELD} />
        </Field>
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <div className={`mb-1 ${LABEL}`}>What you can help with (optional)</div>
        <ContributionChecklist checked={checked} onToggle={toggle} limit={itemLimit} omit={[HONORARIUM_ITEM]} />
      </div>
      <div>
        <SubmitButton type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : BOOK_CTA}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I&apos;ll call you to talk through dates and fees.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
