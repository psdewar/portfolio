"use client";

import { type FormEvent } from "react";
import { useShared, useSubmitLock } from "./FormStore";
import { requestBooking } from "./actions";
import ContributionChecklist from "../components/ContributionChecklist";
import { HONORARIUM_ITEM } from "../lib/sponsor";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  LABEL,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";

export default function RequestForm({ itemLimit }: { itemLimit: number }) {
  const [contact, setContact] = useShared<Contact>("contact", { name: "", email: "", phone: "" });
  const [organization, setOrganization] = useShared("organization", "");
  const [location, setLocation] = useShared("location", "");
  const [dates, setDates] = useShared("dates", "");
  const [notes, setNotes] = useShared("notes", "");
  const [checked, setChecked] = useShared<Set<string>>("checked", new Set());
  const [pending, setPending] = useShared("pending", false);
  const [error, setError] = useShared("error", "");
  const [sent, setSent] = useShared("sent", false);
  const lock = useSubmitLock();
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
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const res = await requestBooking({
        ...contact,
        organization,
        location,
        dates,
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
      <Field label="City and state">
        <input
          name="location"
          autoComplete="address-level2"
          required
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className={FIELD}
        />
      </Field>
      <div>
        <Field label="Dates you're considering">
          <input name="dates" required value={dates} onChange={(e) => setDates(e.target.value)} className={FIELD} />
        </Field>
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
      <p className="text-base text-neutral-700 dark:text-neutral-300">I bring my own equipment.</p>
      <div>
        <div className={`mb-1 ${LABEL}`}>What you can help with (optional)</div>
        <ContributionChecklist checked={checked} onToggle={toggle} limit={itemLimit} omit={[HONORARIUM_ITEM]} />
      </div>
      <div>
        <SubmitButton type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : "Book me for an hour"}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I&apos;ll call you to talk through dates and fees.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
