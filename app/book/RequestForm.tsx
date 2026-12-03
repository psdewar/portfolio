"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ACCENT_LINK, ACCENT_TEXT, BOOK_CTA, SUBMIT_LABEL } from "./book-tokens";
import { usePreview } from "./PosterPreview";
import { CORE_ITEMS, COVER_ITEMS, HONORARIUM_ITEM, TICKET_SALES_ITEM } from "../lib/sponsor";
import { isEmailValid } from "../lib/email";
import { formatLongDate, isRealIsoDate } from "../lib/dates";
import {
  ContactFields,
  FormError,
  LABEL,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";
import { DateDoorFields, DatePicker, DoorTimePicker, VenueField, useVenuePicker } from "../components/booking/PlaceDateFields";

const VENUE_PLACEHOLDER = "Magdalene Carney Institute, West Palm Beach, FL";
const MAX_OTHER_DATES = 3;
// What the agreement checkbox stands for: the first two core items (poster, venue space).
const AGREEMENT_ITEMS = CORE_ITEMS.slice(0, 2);

const NUMBER_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };
type Conflict = { open: string[]; blockers: number };

const dayFullHint = (blockers: number) =>
  `I'm booked for ${blockers === 1 ? "a show" : `${NUMBER_WORDS[blockers] ?? blockers} shows`} that day. Pick another day.`;

export default function RequestForm({ slug, sig }: { slug: string; sig: string }) {
  const [contact, setContact] = useState<Contact>({ name: "", email: "", phone: "" });
  const { setLocation, date, setDate, doorTime, setDoorTime, otherDates, setOtherDates } = usePreview();
  const venue = useVenuePicker({ onChange: setLocation, placeholder: VENUE_PLACEHOLDER });
  const [agreed, setAgreed] = useState(true);
  const [paid, setPaid] = useState<Set<string>>(new Set([HONORARIUM_ITEM]));
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const lock = useRef(false);
  const booked = useRef<Record<string, string>>({});
  const [bookedSlugs, setBookedSlugs] = useState<Record<string, string>>({});
  const anyBooked = Object.keys(bookedSlugs).length > 0;
  const rowBooked = (d: string, t: string) => !!bookedSlugs[`${d}|${t}`];
  const [conflicts, setConflicts] = useState<Record<number, Conflict>>({});
  const toggleIn = (set: typeof setChecked) => (item: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  const toggle = toggleIn(setChecked);
  const togglePaid = toggleIn(setPaid);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    if (!agreed) return setError("Check this to book the concert.");
    if (!contact.name.trim()) return setError("Enter your name.");
    if (!isEmailValid(contact.email.trim()))
      return setError("Enter a valid email address, like name@school.org.");
    if (contact.phone.replace(/\D/g, "").length < 7)
      return setError("Enter a phone number where I can reach you.");
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    const resolved = venue.resolve();
    if (resolved.loc === null) return setError(resolved.error);
    if (!date || !doorTime) return setError("Pick a date and door time.");
    lock.current = true;
    setPending(true);
    setError("");
    let navigating = false;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const slots = [
        { idx: 0, date, doorTime },
        ...otherDates.flatMap((o, j) => (o.date ? [{ idx: j + 1, date: o.date, doorTime: o.doors }] : [])),
      ];
      if (slots.some((s) => !isRealIsoDate(s.date) || s.date < today)) {
        setError("Pick dates that have not passed.");
        return;
      }
      const missing = slots.find((s) => !s.doorTime);
      if (missing) {
        setError(`Pick a door time for ${formatLongDate(missing.date)}.`);
        return;
      }
      if (website) return;
      setConflicts({});
      for (let i = 0; i < slots.length; i++) {
        const key = `${slots[i].date}|${slots[i].doorTime}`;
        if (booked.current[key]) continue;
        const res = await fetch("/api/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            sig,
            name: contact.name.trim(),
            email: contact.email.trim(),
            phone: contact.phone.trim(),
            date: slots[i].date,
            doorTime: slots[i].doorTime,
            items: [...paid, ...checked, ...AGREEMENT_ITEMS],
            venue: resolved.loc.venue || "",
            address: resolved.loc.address || "",
            city: resolved.loc.city || "",
            region: resolved.loc.region || "",
            country: "US",
            website,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data.error === "conflict") {
          setConflicts({ [slots[i].idx]: { open: data.open, blockers: data.blockers } });
          if (slots[i].idx === 0) setDoorTime("");
          else setOtherDates((prev) => prev.map((x, j) => (j === slots[i].idx - 1 ? { ...x, doors: "" } : x)));
          setError(`${formatLongDate(slots[i].date)} isn't open at that time. Pick another.`);
          return;
        }
        if (!res.ok) {
          setError(`${formatLongDate(slots[i].date)} didn't book: ${data.error || "try again in a moment."}`);
          return;
        }
        booked.current[key] = data.slug as string;
        setBookedSlugs({ ...booked.current });
      }
      navigating = true;
      router.push(`/rsvp?submitted=${slots.map((s) => booked.current[`${s.date}|${s.doorTime}`]).join(",")}`);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      if (!navigating) {
        setPending(false);
        lock.current = false;
      }
    }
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
      <ContactFields value={contact} onChange={setContact} namePlaceholder="Your name or organization" />
      <fieldset disabled={anyBooked} className={`min-w-0 border-0 p-0 ${anyBooked ? "opacity-60" : ""}`}>
        <VenueField pickerRef={venue.ref} placeholder={VENUE_PLACEHOLDER} />
      </fieldset>
      <fieldset disabled={rowBooked(date, doorTime)} className={`min-w-0 border-0 p-0 ${rowBooked(date, doorTime) ? "opacity-60" : ""}`}>
      <DateDoorFields
        date={date}
        onDate={(v) => {
          setDate(v);
          setConflicts({});
        }}
        doorTime={doorTime}
        onDoorTime={setDoorTime}
        isBlocked={conflicts[0] ? (t) => !conflicts[0].open.includes(t) : undefined}
        hint={conflicts[0]?.open.length === 0 ? dayFullHint(conflicts[0].blockers) : undefined}
      />
      </fieldset>
      <div className="grid justify-items-start gap-3">
        {otherDates.map((o, i) => (
          <fieldset
            key={i}
            disabled={rowBooked(o.date, o.doors)}
            className={`grid w-full min-w-0 justify-items-start gap-1 border-0 p-0 ${rowBooked(o.date, o.doors) ? "opacity-60" : ""}`}
          >
            <div className="grid w-full grid-cols-2 gap-4">
              <div className="min-w-0">
                <span className={`mb-1 block ${LABEL}`}>Other date {i + 1}</span>
                <DatePicker
                  value={o.date}
                  ariaLabel={`Other date ${i + 1}`}
                  onChange={(v) => {
                    setConflicts({});
                    setOtherDates((prev) => prev.map((x, j) => (j === i ? { ...x, date: v } : x)));
                  }}
                />
              </div>
              <div className="min-w-0">
                <span className={`mb-1 block ${LABEL}`}>Doors open</span>
                <DoorTimePicker
                  value={o.doors}
                  ariaLabel={`Doors open, other date ${i + 1}`}
                  isBlocked={conflicts[i + 1] ? (t) => !conflicts[i + 1].open.includes(t) : undefined}
                  onChange={(v) => setOtherDates((prev) => prev.map((x, j) => (j === i ? { ...x, doors: v } : x)))}
                />
              </div>
            </div>
            {conflicts[i + 1]?.open.length === 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{dayFullHint(conflicts[i + 1].blockers)}</p>
            )}
            <button
              type="button"
              aria-label={`Remove date ${i + 1}`}
              onClick={() => setOtherDates((prev) => prev.filter((_, j) => j !== i))}
              className={`min-h-11 text-left text-base font-medium ${ACCENT_TEXT} hover:underline`}
            >
              Remove
            </button>
          </fieldset>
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
        {[HONORARIUM_ITEM, TICKET_SALES_ITEM].map((item) => (
          <label
            key={item}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 py-1 text-base text-neutral-700 dark:text-neutral-300"
          >
            <input
              type="checkbox"
              checked={paid.has(item)}
              onChange={() => togglePaid(item)}
              className="h-5 w-5 shrink-0 accent-blue-600"
            />
            {item}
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
          {pending ? "Booking…" : SUBMIT_LABEL}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          Booking publishes your concert on{" "}
          <a href="/rsvp" target="_blank" rel="noopener noreferrer" className={`${ACCENT_LINK} underline`}>
            peytspencer.com/rsvp
          </a>{" "}
          and Eventbrite.
        </p>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I bring my own equipment, and setup is under 30 minutes. The concert itself is an hour, then I stay to meet everyone, take photos, and clean up. Plan on about 2.5 hours start to finish.
        </p>
        {anyBooked && (
          <div className="mt-3 text-gray-700 dark:text-gray-200">
            <p className="font-medium">Already booked. These are locked, and resubmitting sends only the rest.</p>
            <ul className="mt-1">
              {Object.entries(bookedSlugs).map(([key, s]) => (
                <li key={key}>
                  {formatLongDate(key.split("|")[0])}:{" "}
                  <a href={`/rsvp/${s}`} className={`${ACCENT_TEXT} hover:underline`}>
                    /rsvp/{s}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
