"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatLongDate, formatTimeAgo } from "../../lib/dates";
import { PAYMENT_OPTIONS } from "../../book/book-tokens";
import type { RequestRow } from "../../lib/booking-requests";

const BTN =
  "min-h-11 rounded-[4px] border border-neutral-300 px-4 text-sm font-semibold text-neutral-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-white";
const PRIMARY = "min-h-11 rounded-[4px] bg-blue-600 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40";

const paymentLabel = (v: string) => PAYMENT_OPTIONS.find((o) => o.value === v)?.email ?? PAYMENT_OPTIONS.find((o) => o.value === v)?.label ?? v;

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-neutral-900 dark:text-neutral-100">{children}</dd>
    </div>
  );
}

function RequestDetail({ row, hostLink }: { row: RequestRow; hostLink?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(action: "touch" | "archive" | "publish") {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/booking-requests/${row.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setError(body.error || "Something went wrong.");
      router.refresh();
    } catch {
      setError("Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const open = row.status === "requested" || row.status === "touched";
  return (
    <div className="border-t border-neutral-200 px-4 py-4 dark:border-neutral-800">
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Detail label="Contact">
          {row.name}
          <br />
          {row.email}
          <br />
          {row.phone}
        </Detail>
        <Detail label="Organization">{row.organization || "None"}</Detail>
        <Detail label="Place">
          {[row.venue, row.address].filter(Boolean).join(", ") || "None"}
          <br />
          {row.city}, {row.region}
        </Detail>
        <Detail label="Date">
          {formatLongDate(row.show_date)}, doors {row.doors}
        </Detail>
        <Detail label="Other dates">
          {row.other_dates.length
            ? row.other_dates.map((o) => (o.doors ? `${formatLongDate(o.date)}, doors ${o.doors}` : formatLongDate(o.date))).join("; ")
            : "None"}
        </Detail>
        <Detail label="Payment">{paymentLabel(row.payment)}</Detail>
        <Detail label="Can contribute">{row.contributions.length ? row.contributions.join(", ") : "None checked"}</Detail>
        <Detail label="Received">{new Date(row.created_at).toLocaleString("en-US")}</Detail>
        {row.touched_at && <Detail label="Touched base">{new Date(row.touched_at).toLocaleDateString("en-US", { dateStyle: "long" })}</Detail>}
      </dl>

      {open && (
        <div className="mt-5 grid gap-3">
          <p className="text-base font-semibold text-neutral-900 dark:text-white">Have we touched base? Ready to publish?</p>
          <div className="flex flex-wrap gap-3">
            <button className={BTN} disabled={busy || row.status !== "requested"} onClick={() => act("touch")}>
              {row.status === "requested" ? "Mark touched base" : "Touched base"}
            </button>
            <button className={PRIMARY} disabled={busy || row.status !== "touched"} onClick={() => act("publish")}>
              Ready to publish
            </button>
            <button className={BTN} disabled={busy} onClick={() => act("archive")}>
              Archive
            </button>
          </div>
        </div>
      )}
      {row.status === "published" && row.published_slug && (
        <p className="mt-5 text-sm text-neutral-900 dark:text-neutral-100">
          Published as{" "}
          <a className="font-semibold text-blue-600 underline" href={`/rsvp/${row.published_slug}`}>
            {row.published_slug}
          </a>
          {hostLink && (
            <>
              {" "}
              ·{" "}
              <a className="font-semibold text-blue-600 underline" href={hostLink}>
                Host link
              </a>
            </>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export default function RequestsClient({ initialRows, hostLinks }: { initialRows: RequestRow[]; hostLinks: Record<string, string> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const live = initialRows.filter((r) => r.status === "requested" || r.status === "touched" || r.status === "publishing");
  const closed = initialRows.filter((r) => !live.includes(r));
  const rows = showClosed ? [...live, ...closed] : live;

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-white">Requests</h1>
        {closed.length > 0 && (
          <button className="min-h-11 text-sm text-neutral-500 underline" onClick={() => setShowClosed((v) => !v)}>
            {showClosed ? "Hide" : "Show"} published and archived ({closed.length})
          </button>
        )}
      </div>
      {rows.length === 0 && <p className="text-sm text-neutral-500">No open requests.</p>}
      <ul className="divide-y divide-neutral-200 rounded-[4px] border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              onClick={() => setOpenId(openId === r.id ? null : r.id)}
              aria-expanded={openId === r.id}
              className="grid min-h-11 w-full grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 px-4 py-3 text-left sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto]"
            >
              <span className="text-sm font-semibold text-neutral-900 dark:text-white">{r.organization || r.name}</span>
              <span className="text-sm text-neutral-600 dark:text-neutral-300">
                {r.city}, {r.region}
              </span>
              <span className="text-sm text-neutral-600 dark:text-neutral-300">{formatLongDate(r.show_date)}</span>
              <span className="text-sm text-neutral-600 dark:text-neutral-300">{paymentLabel(r.payment)}</span>
              <span className="text-sm text-neutral-500">
                {r.status === "requested" ? formatTimeAgo(r.created_at) : r.status}
              </span>
            </button>
            {openId === r.id && <RequestDetail row={r} hostLink={hostLinks[r.id]} />}
          </li>
        ))}
      </ul>
    </main>
  );
}
