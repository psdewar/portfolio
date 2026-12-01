"use client";

import { useState, type FormEvent } from "react";
import { requestBooking } from "./actions";
import { PLACE_KINDS } from "./kinds";
import ContributionChecklist from "../components/ContributionChecklist";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  LABEL,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";

const H2 = "mb-4 text-2xl font-bold text-gray-900 dark:text-white";

export default function RequestForm({ itemLimit }: { itemLimit: number }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const toggle = (item: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  const [contact, setContact] = useState<Contact>({ name: "", email: "", phone: "" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setPending(true);
    setError("");
    try {
      const res = await requestBooking({
        ...contact,
        organization: d.organization,
        kind: d.kind,
        location: d.location,
        dates: d.dates,
        audience: d.audience,
        notes: d.notes,
        website: d.website,
        items: [...checked],
      });
      if (res.ok) setSent(true);
      else setError(res.error);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <section id="request" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-20 pt-6 sm:px-10">
        <p role="status" className="text-xl font-semibold text-gray-900 dark:text-white">
          Got it. I&apos;ll call you to talk through dates and fees.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <section id="request" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-20 pt-6 sm:px-10">
        <h2 className={H2}>Book a show</h2>
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <ContactFields value={contact} onChange={setContact} />
      <Field label="Organization">
        <input name="organization" autoComplete="organization" required className={FIELD} />
      </Field>
      <Field label="Kind of place">
        <select name="kind" required defaultValue="" className={FIELD}>
          <option value="" disabled>
            Choose one
          </option>
          {PLACE_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </Field>
      <Field label="City and state">
        <input name="location" autoComplete="address-level2" required className={FIELD} />
      </Field>
      <Field label="Expected audience">
        <input name="audience" type="number" inputMode="numeric" min={1} required className={FIELD} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Dates you're considering">
          <input name="dates" required className={FIELD} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Anything else (optional)">
          <textarea name="notes" rows={3} className={FIELD} />
        </Field>
      </div>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="sm:col-span-2">
        <div className={`mb-1 ${LABEL}`}>What you can help with (optional)</div>
        <ContributionChecklist checked={checked} onToggle={toggle} limit={itemLimit} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton type="submit" disabled={pending}>
          {pending ? "Sending" : "Book a show"}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I&apos;ll call you to talk through dates and fees.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
        </div>
      </section>
    </form>
  );
}
