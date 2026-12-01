"use server";

import sendgrid from "@sendgrid/mail";
import { headers } from "next/headers";
import { checkRateLimit, getClientIP } from "../api/shared/rate-limit";
import { isEmailValid } from "../lib/email";
import { SUPPORT_ITEMS } from "../lib/sponsor";
import { PLACE_KINDS } from "./kinds";


export interface BookingRequest {
  name: string;
  email: string;
  phone: string;
  organization: string;
  kind: string;
  location: string;
  dates: string;
  audience: string;
  notes: string;
  website: string;
  items: string[];
}

export type BookingResult = { ok: true } | { ok: false; error: string };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function requestBooking(input: BookingRequest): Promise<BookingResult> {
  if (input.website) return { ok: true };

  const f = Object.fromEntries(
    Object.entries(input)
      .filter(([k]) => k !== "items")
      .map(([k, v]) => [k, String(v ?? "").trim().slice(0, 2000)]),
  ) as unknown as BookingRequest;
  const items = SUPPORT_ITEMS.filter((item) => Array.isArray(input.items) && input.items.includes(item));

  if (!f.name) return { ok: false, error: "Enter your name." };
  if (!isEmailValid(f.email))
    return { ok: false, error: "Enter a valid email address, like name@school.org." };
  if (f.phone.replace(/\D/g, "").length < 7)
    return { ok: false, error: "Enter a phone number where I can reach you." };
  if (!f.organization) return { ok: false, error: "Enter your organization." };
  if (!(PLACE_KINDS as readonly string[]).includes(f.kind))
    return { ok: false, error: "Choose the kind of place from the list." };
  if (!f.location) return { ok: false, error: "Enter the city and state." };
  if (!f.dates) return { ok: false, error: "Enter at least one date you are considering." };
  const audience = Number(f.audience);
  if (!Number.isInteger(audience) || audience < 1)
    return { ok: false, error: "Enter the expected audience as a whole number, like 120." };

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
    ["Kind of place", f.kind],
    ["City and state", f.location],
    ["Dates", f.dates],
    ["Expected audience", String(audience)],
    ["Can contribute", items.join(", ") || "None checked"],
    ["Anything else", f.notes || "None"],
  ];

  sendgrid.setApiKey(SENDGRID_API_KEY);
  try {
    await sendgrid.send({
      to: RECIPIENT,
      from: { email: SENDER, name: "Peyt Spencer" },
      replyTo: f.email,
      subject: `Booking request: ${f.organization} (${f.location})`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
      html: `<table cellpadding="6" style="font-family:sans-serif;font-size:15px">${rows
        .map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`)
        .join("")}</table>`,
      mailSettings: { sandboxMode: { enable: ENABLE_SENDGRID_SANDBOX === "yes" } },
    });
  } catch (err) {
    console.error("[book] send failed:", err);
    return { ok: false, error: "Your request did not send. Please try again in a minute." };
  }
  return { ok: true };
}
