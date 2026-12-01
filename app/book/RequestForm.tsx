"use client";

import { useState, type FormEvent } from "react";
import { requestBooking } from "./actions";
import { PLACE_KINDS } from "./kinds";
import {
  ContactFields,
  Field,
  FIELD,
  FormError,
  SubmitButton,
  type Contact,
} from "../components/booking/fields";

export default function RequestForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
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
      <p role="status" className="text-xl font-semibold text-gray-900 dark:text-white">
        Request sent. I&apos;ll call you soon.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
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
        <SubmitButton type="submit" disabled={pending}>
          {pending ? "Sending" : "Request a date"}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I&apos;ll call you to talk through dates and fees.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
