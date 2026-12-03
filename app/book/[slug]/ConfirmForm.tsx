"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isEmailValid } from "../../lib/email";
import { COVER_ITEMS, HONORARIUM_ITEM } from "../../lib/sponsor";
import { BOOK_CTA, SUBMIT_LABEL } from "../book-tokens";
import {
  AGREE_ERROR,
  AGREEMENT_ITEMS,
  AgreementCheckbox,
  focusAgreement,
  CoverFields,
  PAID_ITEMS,
  PaymentFields,
  PublishNote,
  TABLE_ITEM,
 
  toggleIn,
  VENUE_PLACEHOLDER,
} from "../BookFormParts";
import { ContactFields, FormError, SubmitButton, type Contact } from "../../components/booking/fields";
import { DateDoorFields, VenueField, useVenuePicker } from "../../components/booking/PlaceDateFields";

const NUMBER_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

export default function ConfirmForm({
  slug,
  sig,
  host,
  isPrivate = false,
  needsLocation = false,
  date: initialDate,
  publishNote = false,
  splitNote = false,
}: {
  slug: string;
  sig: string;
  host: { name: string; email: string; phone: string; items: string[] };
  isPrivate?: boolean;
  needsLocation?: boolean;
  date: string;
  publishNote?: boolean;
  splitNote?: boolean;
}) {
  const router = useRouter();
  const [contact, setContact] = useState<Contact>({
    name: host.name,
    email: host.email,
    phone: host.phone,
  });
  const { name, email, phone } = contact;
  const [date, setDate] = useState(initialDate ?? "");
  const [doorTime, setDoorTime] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string[] | null>(null);
  const [blockers, setBlockers] = useState(0);
  const dateRowRef = useRef<HTMLDivElement>(null);

  const [agreed, setAgreed] = useState(false);
  const agreeRef = useRef<HTMLInputElement>(null);
  const hasHostItems = host.items.length > 0;
  const [table, setTable] = useState(!hasHostItems || host.items.includes(TABLE_ITEM));
  const [paid, setPaid] = useState<Set<string>>(
    new Set(hasHostItems ? host.items.filter((i) => PAID_ITEMS.includes(i)) : [HONORARIUM_ITEM]),
  );
  const [covered, setCovered] = useState<Set<string>>(
    new Set(host.items.filter((i) => COVER_ITEMS.includes(i))),
  );
  const locked = host.items.filter((i) => !PAID_ITEMS.includes(i) && !COVER_ITEMS.includes(i) && !AGREEMENT_ITEMS.includes(i) && i !== TABLE_ITEM);
  const togglePaid = toggleIn(setPaid);
  const toggleCovered = toggleIn(setCovered);
  // Re-entry lock: disabled={loading} misses a same-frame double-tap, which would
  // promote the draft twice (two shows, two Eventbrite events). Set synchronously.
  const submitting = useRef(false);

  const picker = useVenuePicker({ enabled: needsLocation, placeholder: VENUE_PLACEHOLDER });
  const { venue, address, city, region, country } = picker.place;

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ slug, sig, date });
    if (needsLocation && city && region) {
      Object.entries({ venue, address, city, region, country }).forEach(([k, v]) => params.set(k, v));
    }
    fetch(`/api/confirm?${params}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setOpen(data.open);
        setBlockers(data.blockers);
        setDoorTime((t) => (data.open.includes(t) ? t : ""));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug, sig, date, needsLocation, venue, address, city, region, country]);

  const handleConfirm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting.current) return;
    if (!agreed) {
      setError(AGREE_ERROR);
      focusAgreement(agreeRef.current);
      return;
    }
    if (!name.trim() || !isEmailValid(email)) {
      setError("Add your name and a valid email.");
      return;
    }
    if (!date || !doorTime) {
      setError("Pick a date and door time.");
      return;
    }
    // Location fields only when the draft was created without one. The host may
    // have typed an address without picking a suggestion, so resolve that as a fallback.
    let loc = { venue, address, city, region, country };
    if (needsLocation) {
      const resolved = picker.resolve();
      if (resolved.loc === null) {
        setError(resolved.error);
        return;
      }
      loc = {
        venue: resolved.loc.venue || "",
        address: resolved.loc.address || "",
        city: resolved.loc.city || "",
        region: resolved.loc.region || "",
        country,
      };
    }
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          sig,
          name,
          email,
          phone,
          date,
          doorTime,
          items: [...paid, ...covered, ...AGREEMENT_ITEMS, ...(table ? [TABLE_ITEM] : []), ...locked],
          ...(needsLocation ? loc : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.error === "conflict") {
        setDoorTime("");
        setOpen(data.open);
        setBlockers(data.blockers);
        setLoading(false);
        submitting.current = false;
        dateRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if (!res.ok) {
        setError(data.error || "Couldn't save. Try again in a moment.");
        setLoading(false);
        submitting.current = false;
        return;
      }
      // Promotion mints a new location-derived slug; land on it.
      const finalSlug = (data.slug as string) || slug;
      router.push(isPrivate ? "/rsvp" : `/rsvp?submitted=${finalSlug}`);
    } catch {
      setError("Couldn't save. Try again in a moment.");
      setLoading(false);
      submitting.current = false;
    }
  };

  const isBlocked = (t: string) => open !== null && !open.includes(t);
  const dayFull = open !== null && open.length === 0;
  const showsPhrase = blockers === 1 ? "a show" : `${NUMBER_WORDS[blockers] ?? blockers} shows`;
  const dayFullHint = `I'm booked for ${showsPhrase} that day. Pick another day.`;

  return (
    <form onSubmit={handleConfirm} noValidate className="grid gap-4">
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
      <ContactFields
        value={contact}
        onChange={setContact}
        phoneRequired={false}
        namePlaceholder="Your name or organization"
      />
      {needsLocation && <VenueField pickerRef={picker.ref} placeholder={VENUE_PLACEHOLDER} />}
      <DateDoorFields
        date={date}
        onDate={(v) => {
          setDate(v);
          setOpen(null);
        }}
        doorTime={doorTime}
        onDoorTime={setDoorTime}
        isBlocked={isBlocked}
        hint={dayFull ? dayFullHint : undefined}
        rowRef={dateRowRef}
      />
      <PaymentFields checked={paid} onToggle={togglePaid} table={table} onTable={setTable} />
      <CoverFields checked={covered} onToggle={toggleCovered} />
      <div>
        <SubmitButton type="submit" disabled={loading} className="w-full">
          {loading ? "Booking…" : SUBMIT_LABEL}
        </SubmitButton>
        {splitNote && (
          <p className="mt-3 text-gray-600 dark:text-gray-300">
            I&apos;ll split all donations received after the show 50/50.
          </p>
        )}
        {publishNote && <PublishNote />}
        {error && error !== AGREE_ERROR && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
