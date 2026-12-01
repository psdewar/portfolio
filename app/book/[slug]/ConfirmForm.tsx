"use client";

import { useEffect, useRef } from "react";
import { useShared, useSubmitLock } from "../FormStore";
import { useRouter } from "next/navigation";
import { CaretDownIcon } from "@phosphor-icons/react";
import { isEmailValid } from "../../lib/email";
import { formatEventDateShort, formatLongDate } from "../../lib/dates";
import { DOOR_TIMES } from "../../lib/door-times";
import { useGoogleMaps, createAutocomplete } from "../../lib/maps";
import { resolveLocation } from "../../lib/location";
import { SUPPORT_ITEMS, SPECIAL_ITEMS, DRAFT_DEFAULT_ITEMS } from "../../lib/sponsor";
import ContributionChecklist from "../../components/ContributionChecklist";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  LABEL,
  SubmitButton,
  type Contact,
} from "../../components/booking/fields";

const NUMBER_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four" };

export default function ConfirmForm({
  slug,
  sig,
  host,
  isPrivate = false,
  needsLocation = false,
  date: initialDate,
  primary = true,
}: {
  slug: string;
  sig: string;
  host: { name: string; email: string; phone: string; items: string[] };
  isPrivate?: boolean;
  needsLocation?: boolean;
  date: string;
  // Only one instance of a mirrored pair talks to the availability API.
  primary?: boolean;
}) {
  const router = useRouter();
  const [contact, setContact] = useShared<Contact>("contact", {
    name: host.name,
    email: host.email,
    phone: host.phone,
  });
  const { name, email, phone } = contact;
  const [date, setDate] = useShared("date", initialDate ?? "");
  const [doorTime, setDoorTime] = useShared("doorTime", "");
  const [loading, setLoading] = useShared("loading", false);
  const [error, setError] = useShared("error", "");
  const [open, setOpen] = useShared<string[] | null>("open", null);
  const [blockers, setBlockers] = useShared("blockers", 0);
  const dateRowRef = useRef<HTMLDivElement>(null);

  const initialItems = host.items.filter((item) => SUPPORT_ITEMS.includes(item));
  const [checked, setChecked] = useShared<Set<string>>(
    "checked",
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
  const submitting = useSubmitLock();

  const [venue, setVenue] = useShared("venue", "");
  const [address, setAddress] = useShared("address", "");
  const [city, setCity] = useShared("city", "");
  const [region, setRegion] = useShared("region", "");
  const [country, setCountry] = useShared("country", "US");
  const locRef = useRef<HTMLDivElement>(null);
  const mapsReady = useGoogleMaps();

  useEffect(() => {
    if (!needsLocation || !mapsReady || !locRef.current) return;
    const input = createAutocomplete(
      locRef.current,
      (r) => {
        setVenue(r.venue);
        setAddress(r.address);
        setCity(r.city);
        setRegion(r.region);
        setCountry(r.country);
        input.value = [r.venue, r.city, r.region].filter(Boolean).join(", ");
      },
      { inputClassName: FIELD },
    );
    input.addEventListener("input", () => {
      setCity("");
      setRegion("");
    });
  }, [needsLocation, mapsReady]);

  useEffect(() => {
    if (!primary || !date) return;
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
  }, [primary, slug, sig, date, needsLocation, venue, address, city, region, country]);

  const today = new Date().toISOString().slice(0, 10);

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
      const typed = locRef.current?.querySelector("input")?.value ?? "";
      const resolved = resolveLocation({ venue, address, city, region }, typed);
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

  const fakeField = (filled: boolean) =>
    `${FIELD} group-focus-within:border-blue-600 dark:group-focus-within:border-blue-400 ${filled ? "" : "text-gray-400"}`;

  return (
    <div>
      <div className="mb-6 grid gap-4">
        {needsLocation && (
          <Field label="Venue or address">
            <div ref={locRef}>
              <input type="text" placeholder="Cafe Zoe, Menlo Park, CA" className={FIELD} />
            </div>
          </Field>
        )}
        <div>
          <div ref={dateRowRef} className="grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <span className={`mb-1 block ${LABEL}`}>Date</span>
              <div className="group relative">
                <p aria-hidden="true" className={fakeField(!!date)}>
                  {date ? formatLongDate(date) : "Pick a date"}
                </p>
                <input
                  type="date"
                  value={date}
                  min={today}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && val < today) return;
                    setDate(val);
                    setOpen(null);
                  }}
                  onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                  aria-label="Event date"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus:outline-none"
                />
              </div>
            </div>
            <div className="min-w-0">
              <span className={`mb-1 block ${LABEL}`}>Doors open</span>
              <div className="group relative">
                <p
                  aria-hidden="true"
                  className={`${fakeField(!!doorTime)} flex items-center justify-between gap-2`}
                >
                  <span>{doorTime || "Pick a time"}</span>
                  <CaretDownIcon size={14} className="shrink-0 text-gray-400" />
                </p>
                <select
                  value={doorTime}
                  onChange={(e) => setDoorTime(e.target.value)}
                  aria-label="Doors open"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus:outline-none"
                >
                  <option value="" disabled>
                    Pick a time
                  </option>
                  {DOOR_TIMES.map((t) => (
                    <option key={t} value={t} disabled={isBlocked(t)}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          {dayFull && (
            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{dayFullHint}</p>
          )}
        </div>
        <ContactFields
          value={contact}
          onChange={setContact}
          phoneRequired={false}
          namePlaceholder="Your name or organization"
        />
        <p className="text-base text-neutral-700 dark:text-neutral-300">I bring my own equipment.</p>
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
