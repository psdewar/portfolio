"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { ACCENT_TEXT, BOOK_CTA, SUBMIT_LABEL } from "./book-tokens";
import { AGREE_ERROR, AGREEMENT_ITEMS, AgreementCheckbox, focusAgreement, CoverFields, PaymentFields, PublishNote, TABLE_ITEM, toggleIn, VENUE_PLACEHOLDER } from "./BookFormParts";
import { usePreview } from "./PosterPreview";
import { HONORARIUM_ITEM } from "../lib/sponsor";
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
import { dayFullHint, useOpenDoorTimes, type DayAvailability } from "../components/booking/useOpenDoorTimes";

const MAX_OTHER_DATES = 3;
let formStarted = false;

// Event properties are fixed codes and counts only, never anything typed.
const trackError = (reason: "agree" | "name" | "email" | "phone" | "location" | "date" | "conflict" | "server" | "network") =>
  posthog.capture("booking_form_error", { reason });

function trackStart() {
  if (formStarted) return;
  formStarted = true;
  posthog.capture("booking_form_started");
}

export default function RequestForm({ slug, sig }: { slug: string; sig: string }) {
  const [contact, setContact] = useState<Contact>({ name: "", email: "", phone: "" });
  const { setLocation, date, setDate, doorTime, setDoorTime, otherDates, setOtherDates } = usePreview();
  const venue = useVenuePicker({ onChange: setLocation, placeholder: VENUE_PLACEHOLDER });
  const [agreed, setAgreed] = useState(false);
  const agreeRef = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState(true);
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
  const [conflicts, setConflicts] = useState<Record<number, DayAvailability>>({});
  const mainRowRef = useRef<HTMLDivElement>(null);
  const otherRowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const live = useOpenDoorTimes({ slug, sig, dates: [date, ...otherDates.map((o) => o.date)], place: venue.place });
  const dayAt = (idx: number, d: string): DayAvailability | undefined => conflicts[idx] ?? live[d];
  const blockedAt = (idx: number, d: string) => {
    const day = dayAt(idx, d);
    return day ? (t: string) => !day.open.includes(t) : undefined;
  };
  const hintAt = (idx: number, d: string) => {
    const day = dayAt(idx, d);
    return day?.open.length === 0 ? dayFullHint(day.blockers) : undefined;
  };

  useEffect(() => {
    const day = live[date];
    if (day && !day.open.includes(doorTime)) setDoorTime("");
    setOtherDates((prev) =>
      prev.some((o) => o.doors && live[o.date] && !live[o.date].open.includes(o.doors))
        ? prev.map((o) => (o.doors && live[o.date] && !live[o.date].open.includes(o.doors) ? { ...o, doors: "" } : o))
        : prev,
    );
  }, [live, date, otherDates]);
  const toggle = toggleIn(setChecked);
  const togglePaid = toggleIn(setPaid);

  const fail = (reason: Parameters<typeof trackError>[0], message: string) => {
    trackError(reason);
    setError(message);
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    if (!agreed) {
      fail("agree", AGREE_ERROR);
      focusAgreement(agreeRef.current);
      return;
    }
    if (!contact.name.trim()) return fail("name", "Enter your name.");
    if (!isEmailValid(contact.email.trim()))
      return fail("email", "Enter a valid email address, like name@school.org.");
    if (contact.phone.replace(/\D/g, "").length < 7)
      return fail("phone", "Enter a phone number where I can reach you.");
    const website = String(new FormData(e.currentTarget).get("website") ?? "");
    const resolved = venue.resolve();
    if (resolved.loc === null) return fail("location", resolved.error);
    if (!date || !doorTime) return fail("date", "Pick a date and door time.");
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
        fail("date", "Pick dates that have not passed.");
        return;
      }
      const missing = slots.find((s) => !s.doorTime);
      if (missing) {
        fail("date", `Pick a door time for ${formatLongDate(missing.date)}.`);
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
            items: [...paid, ...checked, ...AGREEMENT_ITEMS, ...(table ? [TABLE_ITEM] : [])],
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
          fail("conflict", `${formatLongDate(slots[i].date)} isn't open at that time. Pick another.`);
          (slots[i].idx === 0 ? mainRowRef.current : otherRowRefs.current[slots[i].idx - 1])?.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        if (!res.ok) {
          fail("server", `${formatLongDate(slots[i].date)} didn't book: ${data.error || "try again in a moment."}`);
          return;
        }
        booked.current[key] = data.slug as string;
        setBookedSlugs({ ...booked.current });
      }
      navigating = true;
      posthog.capture("booking_submitted", { dates: slots.length });
      router.push(`/rsvp?submitted=${slots.map((s) => booked.current[`${s.date}|${s.doorTime}`]).join(",")}`);
    } catch {
      fail("network", "Could not reach the server. Check your connection and try again.");
    } finally {
      if (!navigating) {
        setPending(false);
        lock.current = false;
      }
    }
  }

  // method="dialog" keeps a tap before hydration from sending the fields to the URL.
  return (
    <form method="dialog" onSubmit={onSubmit} onInput={trackStart} noValidate className="grid gap-4">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white">{BOOK_CTA}</h2>
      <AgreementCheckbox
        checked={agreed}
        onChange={(v) => {
          setAgreed(v);
          if (v && error === AGREE_ERROR) setError("");
        }}
        inputRef={agreeRef}
        error={error}
      />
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
        isBlocked={blockedAt(0, date)}
        hint={hintAt(0, date)}
        rowRef={mainRowRef}
      />
      </fieldset>
      <div className="grid justify-items-start gap-3">
        {otherDates.map((o, i) => (
          <fieldset
            key={i}
            disabled={rowBooked(o.date, o.doors)}
            className={`grid w-full min-w-0 justify-items-start gap-1 border-0 p-0 ${rowBooked(o.date, o.doors) ? "opacity-60" : ""}`}
          >
            <div
              ref={(el) => {
                otherRowRefs.current[i] = el;
              }}
              className="grid w-full grid-cols-2 gap-4"
            >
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
                  isBlocked={blockedAt(i + 1, o.date)}
                  onChange={(v) => setOtherDates((prev) => prev.map((x, j) => (j === i ? { ...x, doors: v } : x)))}
                />
              </div>
            </div>
            {hintAt(i + 1, o.date) && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{hintAt(i + 1, o.date)}</p>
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
      <PaymentFields checked={paid} onToggle={togglePaid} table={table} onTable={setTable} />
      <CoverFields checked={checked} onToggle={toggle} />
      <div>
        <SubmitButton type="submit" disabled={pending} className="w-full">
          {pending ? "Booking…" : SUBMIT_LABEL}
        </SubmitButton>
        <PublishNote />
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
        {error && error !== AGREE_ERROR && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
