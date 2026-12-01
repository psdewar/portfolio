"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isEmailValid } from "../../lib/email";
import { formatEventDateShort } from "../../lib/dates";
import { SUPPORT_ITEMS, SPECIAL_ITEMS, DRAFT_DEFAULT_ITEMS } from "../../lib/sponsor";
import ContributionChecklist from "../../components/ContributionChecklist";
import {
  ContactFields,
  Field,
  FormError,
  HourNote,
  LABEL,
  SubmitButton,
  type Contact,
} from "../../components/booking/fields";
import { DateDoorFields, VenueField, useVenuePicker } from "../../components/booking/PlaceDateFields";

const NUMBER_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

export default function ConfirmForm({
  slug,
  sig,
  host,
  isPrivate = false,
  needsLocation = false,
  date: initialDate,
}: {
  slug: string;
  sig: string;
  host: { name: string; email: string; phone: string; items: string[] };
  isPrivate?: boolean;
  needsLocation?: boolean;
  date: string;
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

  const initialItems = host.items.filter((item) => SUPPORT_ITEMS.includes(item));
  const [checked, setChecked] = useState<Set<string>>(
    new Set(host.items.length > 0 ? initialItems : DRAFT_DEFAULT_ITEMS),
  );
  const locked = host.items.filter((item) => SPECIAL_ITEMS.includes(item));

  const toggleItem = (item: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });
  };
  // Re-entry lock: disabled={loading} misses a same-frame double-tap, which would
  // promote the draft twice (two shows, two Eventbrite events). Set synchronously.
  const submitting = useRef(false);

  const picker = useVenuePicker({ enabled: needsLocation });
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

  const handleConfirm = async () => {
    if (submitting.current) return;
    if (!name.trim() || !isEmailValid(email)) {
      setError("Add your name and a valid email.");
      return;
    }
    if (!date || !doorTime) {
      setError("Pick a date and door time.");
      return;
    }
    if (checked.size === 0) {
      setError("Pick at least one way you can contribute.");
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
          items: [...checked, ...locked],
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
    <div>
      <div className="mb-6 grid gap-4">
        <HourNote />
        {needsLocation && <VenueField pickerRef={picker.ref} />}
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
        <ContactFields
          value={contact}
          onChange={setContact}
          phoneRequired={false}
          namePlaceholder="Your name or organization"
        />
        <div>
          <h3 className={`mb-1 ${LABEL}`}>Your contributions</h3>
          <ContributionChecklist checked={checked} onToggle={toggleItem} locked={locked} />
        </div>
      </div>
      <SubmitButton onClick={handleConfirm} disabled={loading} className="w-full">
        {loading
          ? isPrivate
            ? "Confirming…"
            : "Publishing…"
          : isPrivate
            ? `Confirm ${date ? formatEventDateShort(date) : "the date"}`
            : "Confirm and publish"}
      </SubmitButton>
      {error && <FormError>{error}</FormError>}
    </div>
  );
}
