import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const PASS = "maple";
let token = "";
let dir = "";

const db = () => {
  const env: Record<string, string> = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
};

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sign-"));
  const file = path.join(dir, "l.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      slug: `e2e-${Date.now()}`,
      signerName: "E2E Signer",
      title: "E2E",
      salutation: "Hello,",
      paragraphs: ["Body."],
      closing: "Thanks,",
      password: PASS,
    }),
  );
  const out = execFileSync("node", [path.join(__dirname, "..", "scripts", "sign-create.mjs"), file]).toString();
  token = out.match(/\/sign\/(\S+)/)![1];
});

test.afterAll(async () => {
  await db().from("sign_letters").delete().eq("token", token);
  fs.rmSync(dir, { recursive: true, force: true });
});

const SIG = "data:image/png;base64,iVBORw0KGgo=";

test("POST without the cookie is rejected", async ({ request }) => {
  const res = await request.post(`/api/sign/${token}`, {
    data: { addressee: [], salutation: "a", paragraphs: ["b"], closing: "c", signerName: "d", date: "x", fieldValues: {}, signature: SIG },
  });
  expect(res.status()).toBe(401);
});

test("save endpoint rejects non-admin", async ({ request }) => {
  const res = await request.put(`/api/sign/${token}`, {
    data: { addressee: [], salutation: "a", paragraphs: ["b"], closing: "c", signerName: "d" },
  });
  expect(res.status()).toBe(403);
});

test("download is gated", async ({ request }) => {
  expect((await request.get(`/api/sign/${token}/download`)).status()).toBe(404);
});

test("page shows no letter text before the passcode", async ({ request }) => {
  const html = await (await request.get(`/sign/${token}`)).text();
  expect(html).toContain("Open letter");
  expect(html).not.toContain("Body.");
});

const reset = () => db().from("sign_letters").update({ locked_until: null, failed_attempts: 0, total_failed: 0 }).eq("token", token);

test("malformed tokens are 404", async ({ request }) => {
  expect((await request.post(`/api/sign/not_a_token/unlock`, { data: { passcode: PASS } })).status()).toBe(404);
  expect(await (await request.get(`/sign/not_a_token`)).text()).not.toContain("Open letter");
});

test("concurrent wrong guesses cannot outrun the lockout", async ({ request }) => {
  const res = await Promise.all(
    Array.from({ length: 12 }, () => request.post(`/api/sign/${token}/unlock`, { data: { passcode: "zzzzz" } })),
  );
  const codes = res.map((r) => r.status());
  expect(codes.filter((c) => c === 401).length).toBeLessThanOrEqual(4);
  expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(8);
  await reset();
});

test("wrong passcode, then lockout after five misses", async ({ request }) => {
  for (let i = 1; i <= 4; i++) {
    const res = await request.post(`/api/sign/${token}/unlock`, { data: { passcode: "wrong" } });
    expect(res.status()).toBe(401);
  }
  const fifth = await request.post(`/api/sign/${token}/unlock`, { data: { passcode: "wrong" } });
  expect(fifth.status()).toBe(429);
  const correctWhileLocked = await request.post(`/api/sign/${token}/unlock`, { data: { passcode: PASS } });
  expect(correctWhileLocked.status()).toBe(429);
  await reset();
});

test("total miss cap locks the token until reset", async ({ request }) => {
  await db().from("sign_letters").update({ total_failed: 30 }).eq("token", token);
  const res = await request.post(`/api/sign/${token}/unlock`, { data: { passcode: PASS } });
  expect(res.status()).toBe(423);
  await reset();
});

test("non-owner admin role gets no admin access", async ({ playwright, baseURL }) => {
  const env: Record<string, string> = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  if (!env.ADMIN_AGENT_PASSWORD) test.skip();
  const agent = await playwright.request.newContext({ baseURL });
  expect((await agent.post("/api/admin-login", { data: { password: env.ADMIN_AGENT_PASSWORD } })).status()).toBe(200);
  const html = await (await agent.get(`/sign/${token}`)).text();
  expect(html).toContain("Open letter");
  expect(html).not.toContain("Body.");
  const put = await agent.put(`/api/sign/${token}`, { data: { addressee: [], salutation: "a", paragraphs: ["b"], closing: "c", signerName: "d" } });
  expect(put.status()).toBe(403);
  await agent.dispose();
});

test("correct passcode sets the cookie once the lock clears", async ({ request }) => {
  await db().from("sign_letters").update({ locked_until: null, failed_attempts: 0 }).eq("token", token);
  const res = await request.post(`/api/sign/${token}/unlock`, { data: { passcode: " MAPLE " } });
  expect(res.status()).toBe(200);
  expect(res.headers()["set-cookie"]).toContain("HttpOnly");
  const html = await (await request.get(`/sign/${token}`)).text();
  expect(html).toContain("Body.");
  const put = await request.put(`/api/sign/${token}`, {
    data: { addressee: [], salutation: "a", paragraphs: ["b"], closing: "c", signerName: "d" },
  });
  expect(put.status()).toBe(403);
});

test("admin saves a draft, signer sees it, signed letters are read-only for admin", async ({ playwright, baseURL }) => {
  const env: Record<string, string> = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  const admin = await playwright.request.newContext({ baseURL });
  const login = await admin.post("/api/admin-login", { data: { password: env.ADMIN_PASSWORD } });
  expect(login.status()).toBe(200);

  const draft = { addressee: ["Line one"], salutation: "Dear friend,", paragraphs: ["Admin edited body."], closing: "Warmly,", signerName: "E2E Signer" };
  expect((await admin.put(`/api/sign/${token}`, { data: draft })).status()).toBe(200);
  const html = await (await admin.get(`/sign/${token}`)).text();
  expect(html).toContain("Save draft");
  expect(html).toContain("Admin edited body.");

  const signer = await playwright.request.newContext({ baseURL });
  await db().from("sign_letters").update({ locked_until: null, failed_attempts: 0 }).eq("token", token);
  await signer.post(`/api/sign/${token}/unlock`, { data: { passcode: PASS } });
  expect(await (await signer.get(`/sign/${token}`)).text()).toContain("Admin edited body.");

  await db().from("sign_letters").update({ signed_at: new Date().toISOString() }).eq("token", token);
  expect((await admin.put(`/api/sign/${token}`, { data: draft })).status()).toBe(409);
  expect(await (await admin.get(`/sign/${token}`)).text()).toContain("Sent. Thank you!");
  await admin.dispose();
  await signer.dispose();
});
