"use client";

import { useState, type FormEvent } from "react";
import { requestBooking } from "./actions";
import ContributionChecklist from "../components/ContributionChecklist";
import IBring from "./IBring";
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

export default function RequestForm({
  itemLimit,
  onPreview,
}: {
  itemLimit: number;
  onPreview?: (organization: string, location: string) => void;
}) {
  const [preview, setPreview] = useState({ organization: "", location: "" });
  const updatePreview = (key: "organization" | "location", value: string) => {
    const next = { ...preview, [key]: value };
    setPreview(next);
    onPreview?.(next.organization, next.location);
  };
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
        location: d.location,
        dates: d.dates,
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
      <p role="status" className="text-xl font-semibold text-gray-900 dark:text-white">
        Got it. I&apos;ll call you to talk through dates and fees.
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
          onChange={(e) => updatePreview("organization", e.target.value)}
          className={FIELD}
        />
      </Field>
      <Field label="City and state">
        <input
          name="location"
          autoComplete="address-level2"
          required
          onChange={(e) => updatePreview("location", e.target.value)}
          className={FIELD}
        />
      </Field>
      <div>
        <Field label="Dates you're considering">
          <input name="dates" required className={FIELD} />
        </Field>
      </div>
      <div>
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
      <IBring />
      <div>
        <div className={`mb-1 ${LABEL}`}>What you can help with (optional)</div>
        <ContributionChecklist checked={checked} onToggle={toggle} limit={itemLimit} omit={[HONORARIUM_ITEM]} />
      </div>
      <div>
        <SubmitButton type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : "Book a show"}
        </SubmitButton>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          I&apos;ll call you to talk through dates and fees.
        </p>
        {error && <FormError>{error}</FormError>}
      </div>
    </form>
  );
}
