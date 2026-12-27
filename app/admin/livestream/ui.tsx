import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { CHANNEL_MARKS } from "../../components/ChannelMarks";
import { CHANNEL_LABELS, type Channel } from "../../lib/live-network";

export const textBody = "text-base [@media(min-width:1600px)_and_(min-height:900px)]:text-lg";
export const textHelper = "text-sm [@media(min-width:1600px)_and_(min-height:900px)]:text-base";
export const textButton = "text-base [@media(min-width:1600px)_and_(min-height:900px)]:text-lg";

export const inputClass =
  "w-full min-h-11 px-2 py-1.5 [@media(min-width:1600px)_and_(min-height:900px)]:px-3 [@media(min-width:1600px)_and_(min-height:900px)]:py-2 " + textBody + " rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#d4a553]";
export const labelClass = "block mb-1 " + textHelper + " font-medium text-neutral-700 dark:text-neutral-300";
export const primaryButtonClass =
  "min-h-11 px-4 py-2 [@media(min-width:1600px)_and_(min-height:900px)]:px-5 [@media(min-width:1600px)_and_(min-height:900px)]:py-2.5 " + textButton + " bg-[#d4a553] hover:bg-[#c99a48] disabled:opacity-50 disabled:hover:bg-[#d4a553] text-black font-medium rounded-lg transition-colors";
export const secondaryButtonClass =
  "inline-flex items-center justify-center min-h-11 px-4 py-2 [@media(min-width:1600px)_and_(min-height:900px)]:px-5 [@media(min-width:1600px)_and_(min-height:900px)]:py-2.5 " + textButton + " border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 font-medium rounded-lg transition-colors text-center";
export const dangerButtonClass =
  "inline-flex items-center justify-center min-h-11 px-4 py-2 [@media(min-width:1600px)_and_(min-height:900px)]:px-5 [@media(min-width:1600px)_and_(min-height:900px)]:py-2.5 " + textButton + " border border-red-600 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50 font-medium rounded-lg transition-colors";
export const checkRowClass = "flex items-center gap-3 min-h-11 cursor-pointer";
export const checkboxClass = "h-5 w-5 shrink-0 accent-[#d4a553] [@media(min-width:1600px)_and_(min-height:900px)]:h-6 [@media(min-width:1600px)_and_(min-height:900px)]:w-6";
export const helperClass = textHelper + " text-neutral-500 dark:text-neutral-400";
// Sized in px: marks that grow with the text size squeeze the words beside them.
export const brandIconClass = "h-[28px] w-[28px] shrink-0 [@media(min-width:1600px)_and_(min-height:900px)]:h-[32px] [@media(min-width:1600px)_and_(min-height:900px)]:w-[32px]";
export const focusRingClass = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a553]";

export type Message = { type: "success" | "error"; text: string };

export async function sendJson<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error("No connection");
  });
  // A gateway error page is not JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

/** The channels a field is sent to, as their marks. `id` is for the field's aria-describedby. */
export function UsedBy({ id, channels }: { id: string; channels: Channel[] }) {
  const names = channels.map((channel) => CHANNEL_LABELS[channel]);
  const last = names.pop();
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span id={id} className="sr-only">
        Used by {names.length ? `${names.join(", ")} and ${last}` : last}
      </span>
      <span aria-hidden className="flex gap-1">
        {channels.map((channel) => {
          const Mark = CHANNEL_MARKS[channel];
          return <Mark key={channel} className="h-4 w-4 shrink-0" />;
        })}
      </span>
    </span>
  );
}

/** A field's name and its marks on one line. The marks' id is the field's id plus "-to". */
export function FieldLabel({
  htmlFor,
  channels,
  children,
  note,
}: {
  htmlFor: string;
  channels: Channel[];
  children: ReactNode;
  note?: string;
}) {
  return (
    <div className="mb-1 flex flex-wrap items-center gap-x-2 [@media(max-height:600px)]:mb-0">
      <label htmlFor={htmlFor} className={`${labelClass} !mb-0`}>
        {children}
      </label>
      <UsedBy id={`${htmlFor}-to`} channels={channels} />
      {note && (
        <span id={`${htmlFor}-note`} className={helperClass}>
          {note}
        </span>
      )}
    </div>
  );
}

// iOS draws a native select 26px high whatever its min-height, hence appearance-none and our own arrow.
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={`${inputClass} appearance-none !pr-10`} />
      <CaretDownIcon
        size={16}
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 dark:text-neutral-400"
      />
    </span>
  );
}

// The native file button is clipped in iOS Safari, so the input is hidden behind our own.
export function FilePicker({
  fileName,
  onPick,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  fileName?: string;
  onPick: (file: File) => void;
}) {
  return (
    <label className={`flex min-w-0 flex-wrap items-center gap-3 ${props.disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input
        {...props}
        type="file"
        className="peer sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared so choosing the same file again still counts.
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      <span
        aria-hidden
        className={`${secondaryButtonClass} peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#d4a553]`}
      >
        Choose file
      </span>
      <span className={`min-w-0 break-all ${helperClass}`}>{fileName || "No file chosen"}</span>
    </label>
  );
}

export function Notice({ message }: { message: Message }) {
  return (
    <div
      role="status"
      className={`p-3 rounded-lg ${textBody} ${
        message.type === "success"
          ? "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
          : "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400"
      }`}
    >
      {message.text}
    </div>
  );
}
