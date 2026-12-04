#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
for (const line of fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^"|"$/g, "");
}

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/sign-create.mjs <letter.json> [--replace]");
  process.exit(1);
}
if (path.resolve(file).startsWith(root + path.sep)) {
  console.error("Keep the letter JSON outside the repo.");
  process.exit(1);
}

const l = JSON.parse(fs.readFileSync(file, "utf8"));
for (const k of ["slug", "signerName", "title", "salutation", "closing"]) {
  if (!l[k]) throw new Error(`Missing "${k}"`);
}
if (!Array.isArray(l.paragraphs) || !l.paragraphs.length) throw new Error('Missing "paragraphs"');

const token = randomBytes(24).toString("base64url");
const passcode = String(l.password ?? l.slug).trim().toLowerCase();
const salt = randomBytes(16);
const passHash = `scrypt$${salt.toString("base64")}$${scryptSync(passcode, salt, 32).toString("base64")}`;

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const { data: existing } = await db.from("sign_letters").select("token,pdf_path").eq("slug", l.slug).maybeSingle();
if (existing) {
  if (!process.argv.includes("--replace")) {
    console.error(`Slug "${l.slug}" already exists. Pass --replace to overwrite it.`);
    process.exit(1);
  }
  if (existing.pdf_path) await db.storage.from("sign-letters").remove([existing.pdf_path]);
  await db.from("sign_letters").delete().eq("token", existing.token);
}
const { error } = await db.from("sign_letters").insert({
  token,
  slug: l.slug,
  signer_name: l.signerName,
  title: l.title,
  pass_hash: passHash,
  definition: {
    addressee: l.addressee ?? [],
    salutation: l.salutation,
    paragraphs: l.paragraphs,
    closing: l.closing,
    signerName: l.signerName,
    fields: l.fields ?? [],
  },
});
if (error) throw new Error(error.message);

console.log(`Dev:  https://dev.peytspencer.com/sign/${token}`);
console.log(`Prod: https://peytspencer.com/sign/${token}`);
console.log("Passcode: the signer's first name (from the JSON password key, or the slug)");
