"use client";

import { useState, type FormEvent } from "react";
import { requestBooking } from "./actions";
import { PLACE_KINDS } from "./kinds";

const FIELD =
  "block w-full rounded-[var(--btn-r)] border border-gray-300 px-3 py-2 bg-white text-gray-900 " +
  "placeholder:text-gray-400 focus:border-blue-600 focus:ring-blue-600 " +
  "dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:focus:border-blue-400 " +
  "dark:focus:ring-blue-400";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

export default function RequestForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setPending(true);
    setError("");
    try {
      const res = await requestBooking({
        name: d.name,
        email: d.email,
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
        Request sent. I&apos;ll reply by email.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Name">
        <input name="name" autoComplete="name" required className={FIELD} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" autoComplete="email" required className={FIELD} />
      </Field>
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
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[var(--btn-r)] bg-blue-600 px-6 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {pending ? "Sending" : "Request a date"}
        </button>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
