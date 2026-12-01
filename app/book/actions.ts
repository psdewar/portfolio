"use server";

import sendgrid from "@sendgrid/mail";
import { BOOK_CTA, PAYMENT_OPTIONS } from "./book-tokens";
import { headers } from "next/headers";
import { checkRateLimit, getClientIP } from "../api/shared/rate-limit";
import { isEmailValid } from "../lib/email";
import { COVER_ITEMS } from "../lib/sponsor";
import { DOOR_TIMES } from "../lib/door-times";
import { formatLongDate } from "../lib/dates";
import { locationError } from "../lib/location";
import { insertBookingRequest, type RequestRow } from "../lib/booking-requests";


export interface BookingRequest {
  name: string;
  email: string;
  phone: string;
  organization: string;
  venue: string;
  address: string;
  city: string;
  region: string;
  date: string;
  doorTime: string;
  agreed: boolean;
  payment: string;
  otherDates: { date: string; doors?: string }[];
  website: string;
  items: string[];
}

export type BookingResult = { ok: true } | { ok: false; error: string };

const isRealIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function requestBooking(input: BookingRequest): Promise<BookingResult> {
  if (input.website) return { ok: true };

  const f = Object.fromEntries(
    Object.entries(input)
      .filter(([k]) => k !== "items" && k !== "otherDates" && k !== "agreed")
      .map(([k, v]) => [k, String(v ?? "").trim().slice(0, 2000)]),
  ) as unknown as BookingRequest;
  const items = COVER_ITEMS.filter((item) => Array.isArray(input.items) && input.items.includes(item));

  if (!f.name) return { ok: false, error: "Enter your name." };
  if (!isEmailValid(f.email))
    return { ok: false, error: "Enter a valid email address, like name@school.org." };
  if (f.phone.replace(/\D/g, "").length < 7)
    return { ok: false, error: "Enter a phone number where I can reach you." };
  if (input.agreed !== true) return { ok: false, error: "Check this to send your request." };
  const payment = PAYMENT_OPTIONS.find((o) => o.value === f.payment);
  if (!payment) return { ok: false, error: "Choose how the concert will be paid for." };
  const placeError = locationError(f);
  if (placeError) return { ok: false, error: placeError };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date < new Date().toISOString().slice(0, 10))
    return { ok: false, error: "Pick a date that has not passed." };
  const today = new Date().toISOString().slice(0, 10);
  const rawOther: unknown[] = Array.isArray(input.otherDates) ? input.otherDates : [];
  if (rawOther.length > 3) return { ok: false, error: "Add at most 3 other dates." };
  const otherDates = rawOther
    .map((o) => {
      const r = (o ?? {}) as { date?: unknown; doors?: unknown };
      return { date: String(r.date ?? "").trim(), doors: String(r.doors ?? "").trim() };
    })
    .filter((o) => o.date);
  if (!otherDates.every((o) => isRealIsoDate(o.date) && o.date >= today))
    return { ok: false, error: "Other dates must be real dates that have not passed." };
  if (!otherDates.every((o) => !o.doors || DOOR_TIMES.includes(o.doors)))
    return { ok: false, error: "Pick a door time from the list." };
  if (!DOOR_TIMES.includes(f.doorTime)) return { ok: false, error: "Pick a door time." };

  const ip = getClientIP(new Request("http://localhost", { headers: await headers() }));
  if (!checkRateLimit(ip, "booking").allowed)
    return { ok: false, error: "Too many requests. Try again in a few minutes." };

  // The admin list is the source of truth; the email is only a notification, so either one landing is enough.
  const saved = await insertBookingRequest({
    name: f.name,
    email: f.email,
    phone: f.phone,
    organization: f.organization || null,
    venue: f.venue || null,
    address: f.address || null,
    city: f.city,
    region: f.region,
    show_date: f.date,
    doors: f.doorTime,
    agreed: true,
    payment: payment.value as RequestRow["payment"],
    other_dates: otherDates.map((o) => (o.doors ? o : { date: o.date })),
    contributions: items,
  }).then(
    () => true,
    (err) => {
      console.error("[book] save failed:", err);
      return false;
    },
  );

  const { SENDGRID_API_KEY, SENDER, RECIPIENT, ENABLE_SENDGRID_SANDBOX } = process.env;
  if (!SENDGRID_API_KEY || !SENDER || !RECIPIENT) {
    console.error("[book] email env missing");
    return saved ? { ok: true } : { ok: false, error: "Sending is down right now. Please try again in a few minutes." };
  }

  const rows: [string, string][] = [
    ["Name", f.name],
    ["Email", f.email],
    ["Phone", f.phone],
    ["Organization", f.organization || "None"],
    ["Venue", f.venue || "None"],
    ["Agreed to spread the word and arrange the venue space", "Yes"],
    ["Payment", payment.email ?? payment.label],
    ["Address", f.address || "None"],
    ["City and state", `${f.city}, ${f.region}`],
    ["Date", formatLongDate(f.date)],
    ["Doors open", f.doorTime],
    ["Other dates", otherDates.map((o) => (o.doors ? `${formatLongDate(o.date)}, doors ${o.doors}` : formatLongDate(o.date))).join("; ") || "None"],
    ["Can also cover", items.join(", ") || "None checked"],
  ];

  sendgrid.setApiKey(SENDGRID_API_KEY);
  try {
    await sendgrid.send({
      to: RECIPIENT,
      from: { email: SENDER, name: "Peyt Spencer" },
      replyTo: f.email,
      subject: `${BOOK_CTA}: ${f.organization || f.name} (${f.city}, ${f.region})`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
      html: `<table cellpadding="6" style="font-family:sans-serif;font-size:15px">${rows
        .map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`)
        .join("")}</table>`,
      mailSettings: { sandboxMode: { enable: ENABLE_SENDGRID_SANDBOX === "yes" } },
    });
  } catch (err) {
    console.error("[book] send failed:", err);
    if (!saved) return { ok: false, error: "Your booking did not send. Please try again in a minute." };
  }
  return { ok: true };
}
