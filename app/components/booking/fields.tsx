import type { ButtonHTMLAttributes, ReactNode } from "react";

export const FIELD =
  "block min-h-11 w-full rounded-[var(--btn-r)] border border-gray-300 px-3 py-2 text-base bg-white text-gray-900 " +
  "placeholder:text-gray-400 focus:border-blue-600 focus:ring-blue-600 " +
  "dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:focus:border-blue-400 " +
  "dark:focus:ring-blue-400";

export const LABEL = "text-sm font-medium text-gray-700 dark:text-gray-300";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={`block ${LABEL}`}>
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

export interface Contact {
  name: string;
  email: string;
  phone: string;
}

export function ContactFields({
  value,
  onChange,
  phoneRequired = true,
  namePlaceholder,
}: {
  value: Contact;
  onChange: (next: Contact) => void;
  phoneRequired?: boolean;
  namePlaceholder?: string;
}) {
  const set = (k: keyof Contact) => (e: { target: { value: string } }) =>
    onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <Field label="Name">
        <input
          name="name"
          autoComplete="name"
          placeholder={namePlaceholder}
          value={value.name}
          onChange={set("name")}
          className={FIELD}
        />
      </Field>
      <Field label="Email">
        <input
          name="email"
          type="email"
          autoComplete="email"
          value={value.email}
          onChange={set("email")}
          className={FIELD}
        />
      </Field>
      <Field label={phoneRequired ? "Phone" : "Phone (optional)"}>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          value={value.phone}
          onChange={set("phone")}
          className={FIELD}
        />
      </Field>
    </>
  );
}

export function SubmitButton({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`min-h-11 rounded-[var(--btn-r)] bg-blue-600 px-6 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    />
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">
      {children}
    </p>
  );
}
