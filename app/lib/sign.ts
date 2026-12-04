import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { supabaseAdmin } from "../../lib/supabase-admin";
import { roleForToken } from "../api/shared/admin-auth";
import { inlineAsset } from "../api/poster/html";
import type { LetterDefinition, LetterSubmission } from "./sign-shared";

export const SIGN_BUCKET = "sign-letters";
export const MAX_MISSES = 5;
export const LOCK_MINUTES = 15;
const COOKIE_MAX_AGE = 60 * 60 * 24;

export interface LetterRow {
  token: string;
  slug: string;
  signer_name: string;
  title: string;
  definition: LetterDefinition;
  pass_hash: string;
  failed_attempts: number;
  locked_until: string | null;
  total_failed: number;
  signed_at: string | null;
  pdf_path: string | null;
}

export const isValidToken = (token: string) => /^[A-Za-z0-9_-]{32}$/.test(token);

function cookieValue(header: string | null, name: string): string | undefined {
  for (const part of (header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export async function getLetter(token: string): Promise<LetterRow | null> {
  if (!isValidToken(token)) return null;
  const { data } = await supabaseAdmin.from("sign_letters").select("*").eq("token", token).maybeSingle();
  return (data as LetterRow | null) ?? null;
}

export function verifyPasscode(passcode: string, stored: string): boolean {
  passcode = passcode.trim().toLowerCase();
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = scryptSync(passcode, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

export const signCookieName = (token: string) => `sign_${token.slice(0, 16)}`;

function mac(token: string, exp: number): string {
  return createHmac("sha256", secret()).update(`sign:${token}:${exp}`).digest("base64url");
}

export function makeSignCookie(token: string) {
  const exp = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE;
  return {
    name: signCookieName(token),
    value: `${exp}.${mac(token, exp)}`,
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    },
  };
}

export function checkSignCookie(token: string, value: string | undefined): boolean {
  if (!value) return false;
  const [expStr, sig] = value.split(".");
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  const expected = Buffer.from(mac(token, exp));
  const actual = Buffer.from(sig);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export type Access = "admin" | "signer" | null;

export async function accessForRequest(token: string, request: Request): Promise<Access> {
  if (!isValidToken(token)) return null;
  const header = request.headers.get("cookie");
  if ((await roleForToken(cookieValue(header, "admin-auth"))) === "owner") return "admin";
  return checkSignCookie(token, cookieValue(header, signCookieName(token))) ? "signer" : null;
}

export async function accessForPage(token: string): Promise<Access> {
  if (!isValidToken(token)) return null;
  const jar = await cookies();
  if ((await roleForToken(jar.get("admin-auth")?.value)) === "owner") return "admin";
  return checkSignCookie(token, jar.get(signCookieName(token))?.value) ? "signer" : null;
}

const tinosFace = (style: string, weight: number, file: string) =>
  `@font-face{font-family:"Tinos";font-style:${style};font-weight:${weight};src:url("${inlineAsset(`fonts/${file}`, "font/woff2")}") format("woff2")}`;

const fontCss = () =>
  [
    tinosFace("normal", 400, "tinos-400.woff2"),
    tinosFace("normal", 700, "tinos-700.woff2"),
    tinosFace("italic", 400, "tinos-400-italic.woff2"),
  ].join("\n");

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const lines = (arr: string[]) => arr.map(esc).join("<br>");

export function renderLetterHtml(def: LetterDefinition, sub: LetterSubmission): string {
  const fields = def.fields
    .map((f) => sub.fieldValues[f.key] ?? "")
    .filter((v) => v)
    .map((v) => `<div class="f">${esc(v)}</div>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${fontCss()}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#111}
body{font:16px/1.5 "Times New Roman",Tinos,Times,serif;width:624px}
.t{white-space:pre-wrap;overflow-wrap:anywhere}
p{margin:0 0 1em}
.a{margin:0 0 1em}
.sig{margin:1.4em 0 .2em;height:90px}
.sig img{max-height:90px;max-width:300px;display:block}
.f{margin-top:.15em;font-size:14px;color:#222}
.nobreak{break-inside:avoid}
</style></head><body>
<p class="t">${esc(sub.date)}</p>
${sub.addressee.length ? `<p class="a">${lines(sub.addressee)}</p>` : ""}
<p class="t">${esc(sub.salutation)}</p>
${sub.paragraphs.map((p) => `<p class="t">${esc(p)}</p>`).join("\n")}
<div class="nobreak"><p class="t" style="margin-bottom:0">${esc(sub.closing)}</p>
<div class="sig"><img src="${sub.signature}"></div>
<div class="t">${esc(sub.signerName)}</div>
${fields}</div>
</body></html>`;
}
