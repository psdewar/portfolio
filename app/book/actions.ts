"use server";

import sendgrid from "@sendgrid/mail";
import { BOOK_CTA } from "./book-tokens";
import { headers } from "next/headers";
import { checkRateLimit, getClientIP } from "../api/shared/rate-limit";
import { isEmailValid } from "../lib/email";
import { SUPPORT_ITEMS } from "../lib/sponsor";
import { DOOR_TIMES } from "../lib/door-times";
import { formatLongDate } from "../lib/dates";
import { locationError } from "../lib/location";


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
  otherDates: string[];
  notes: string;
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
      .filter(([k]) => k !== "items" && k !== "otherDates")
      .map(([k, v]) => [k, String(v ?? "").trim().slice(0, 2000)]),
  ) as unknown as BookingRequest;
  const items = SUPPORT_ITEMS.filter((item) => Array.isArray(input.items) && input.items.includes(item));

  if (!f.name) return { ok: false, error: "Enter your name." };
  if (!isEmailValid(f.email))
    return { ok: false, error: "Enter a valid email address, like name@school.org." };
  if (f.phone.replace(/\D/g, "").length < 7)
    return { ok: false, error: "Enter a phone number where I can reach you." };
  if (!f.organization) return { ok: false, error: "Enter your organization." };
  const placeError = locationError(f);
  if (placeError) return { ok: false, error: placeError };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date < new Date().toISOString().slice(0, 10))
    return { ok: false, error: "Pick a date that has not passed." };
  const today = new Date().toISOString().slice(0, 10);
  const rawOther: unknown[] = Array.isArray(input.otherDates) ? input.otherDates : [];
  if (rawOther.length > 3) return { ok: false, error: "Add at most 3 other dates." };
  const otherDates = rawOther.map((d) => String(d ?? "").trim()).filter(Boolean);
  if (!otherDates.every((d) => isRealIsoDate(d) && d >= today))
    return { ok: false, error: "Other dates must be real dates that have not passed." };
  if (!DOOR_TIMES.includes(f.doorTime)) return { ok: false, error: "Pick a door time." };

  const ip = getClientIP(new Request("http://localhost", { headers: await headers() }));
  if (!checkRateLimit(ip, "booking").allowed)
    return { ok: false, error: "Too many requests. Try again in a few minutes." };

  const { SENDGRID_API_KEY, SENDER, RECIPIENT, ENABLE_SENDGRID_SANDBOX } = process.env;
  if (!SENDGRID_API_KEY || !SENDER || !RECIPIENT) {
    console.error("[book] email env missing");
    return { ok: false, error: "Sending is down right now. Please try again in a few minutes." };
  }

  const rows: [string, string][] = [
    ["Name", f.name],
    ["Email", f.email],
    ["Phone", f.phone],
    ["Organization", f.organization],
    ["Venue", f.venue || "None"],
    ["Address", f.address || "None"],
    ["City and state", `${f.city}, ${f.region}`],
    ["Date", formatLongDate(f.date)],
    ["Doors open", f.doorTime],
    ["Other dates", otherDates.map(formatLongDate).join(", ") || "None"],
    ["Can contribute", items.join(", ") || "None checked"],
    ["Anything else", f.notes || "None"],
  ];

  sendgrid.setApiKey(SENDGRID_API_KEY);
  try {
    await sendgrid.send({
      to: RECIPIENT,
      from: { email: SENDER, name: "Peyt Spencer" },
      replyTo: f.email,
      subject: `${BOOK_CTA}: ${f.organization} (${f.city}, ${f.region})`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
      html: `<table cellpadding="6" style="font-family:sans-serif;font-size:15px">${rows
        .map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`)
        .join("")}</table>`,
      mailSettings: { sandboxMode: { enable: ENABLE_SENDGRID_SANDBOX === "yes" } },
    });
  } catch (err) {
    console.error("[book] send failed:", err);
    return { ok: false, error: "Your booking did not send. Please try again in a minute." };
  }
  return { ok: true };
}
