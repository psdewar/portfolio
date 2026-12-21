import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { muteBrowserAudio } from "./helpers/mute";
import { createClient } from "@supabase/supabase-js";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";

const env: Record<string, string> = {};
for (const l of fs
  .readFileSync(path.join(__dirname, "..", ".env.local"), "utf8")
  .split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2];
}
const db = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const s3 = new S3Client({
  region: "auto",
  endpoint: env.S3_ENDPOINT,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
  forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
});

const NAME = "Zelda Quillfeather";
const LINE = "Bring the heat, keep it kind";
const tokens = { active: "", off: "", dl: "" };
const newToken = () => randomBytes(24).toString("base64url");

const wav = (seconds: number) => {
  const rate = 8000;
  const data = Buffer.alloc(rate * seconds, 128);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate, 28);
  h.writeUInt16LE(1, 32);
  h.writeUInt16LE(8, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
};

const listKeys = async (prefix: string) => {
  const res = await s3.send(
    new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: prefix }),
  );
  return (res.Contents ?? []).map((o) => o.Key!);
};

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15000 });

type Start = { id: number; when: number; offset: number; length: number };

const captureStarts = () => {
  const w = window as unknown as { __starts: Start[] };
  w.__starts = [];
  const ids = new WeakMap<AudioBuffer, number>();
  let next = 0;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...args: [number?, number?, number?]
  ) {
    const buffer = this.buffer;
    if (buffer && !ids.has(buffer)) ids.set(buffer, ++next);
    w.__starts.push({
      id: buffer ? ids.get(buffer)! : 0,
      when: args[0] ?? 0,
      offset: args[1] ?? 0,
      length: buffer?.length ?? 0,
    });
    return start.apply(this, args);
  };
};

test.beforeEach(async ({ context }) => {
  await muteBrowserAudio(context);
  await context.addInitScript(captureStarts);
});

test.beforeAll(async () => {
  tokens.active = newToken();
  tokens.off = newToken();
  tokens.dl = newToken();
  const { error } = await db()
    .from("verse_invites")
    .insert([
      {
        token: tokens.active,
        name: NAME,
        song: "best-foot-forward",
        line: LINE,
        active: true,
      },
      {
        token: tokens.off,
        name: "Inactive Person",
        song: "best-foot-forward",
        line: LINE,
        active: false,
      },
      {
        token: tokens.dl,
        name: "Download Tester",
        song: "best-foot-forward",
        line: LINE,
        active: true,
      },
    ]);
  if (error) throw error;
});

test.afterAll(async () => {
  await db().from("verse_invites").delete().in("token", Object.values(tokens));
  for (const token of Object.values(tokens)) {
    for (const key of await listKeys(`verses/${token}/`)) {
      await s3.send(
        new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
      );
    }
  }
});

const post = (
  request: import("@playwright/test").APIRequestContext,
  token: string,
  data: object,
) => request.post(`/api/verse/${token}/upload`, { data });

test("bad and inactive tokens are 404 for page, beat and upload", async ({
  request,
}) => {
  for (const token of ["not_a_token", newToken(), tokens.off]) {
    const html = await (await request.get(`/verse/${token}`)).text();
    expect(html).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(html).not.toContain("Download the beat");
    expect(html).not.toContain(LINE);
    expect((await request.get(`/api/verse/${token}/beat/mp3`)).status()).toBe(
      404,
    );
    expect(
      (
        await request.get(`/api/verse/${token}/beat/wav`, {
          headers: { range: "bytes=0-9" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await post(request, token, {
          action: "create",
          filename: "a.wav",
          size: 10,
        })
      ).status(),
    ).toBe(404);
  }
  expect(
    (await request.get(`/api/verse/${tokens.active}/beat/flac`)).status(),
  ).toBe(404);
});

test("page shows the name and line, is noindex, and keeps the name out of metadata", async ({
  page,
}) => {
  await page.goto(`/verse/${tokens.active}`);
  await expect(page.getByText(`Hi ${NAME},`).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: LINE })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Download the beat" }),
  ).toHaveAttribute("download", "");
  await expect(
    page.getByRole("button", { name: "Play the instrumental" }),
  ).toBeVisible();
  await expect(
    page.getByRole("slider", { name: "Position in the instrumental" }),
  ).toBeVisible();
  await expect(page.locator("nav, footer")).toHaveCount(0);

  const title = "Peyt Spencer invited you to collaborate on Best Foot Forward";
  await expect(page).toHaveTitle(title);
  const meta = await page.evaluate(() => ({
    title: document.title,
    tags: Array.from(document.querySelectorAll("meta")).map((m) => ({
      key: m.getAttribute("name") || m.getAttribute("property") || "",
      content: m.getAttribute("content") || "",
    })),
  }));
  const get = (key: string) => meta.tags.find((t) => t.key === key)?.content;
  expect(get("robots")).toContain("noindex");
  expect(get("robots")).toContain("nofollow");
  expect(get("og:title")).toBe(title);
  expect(get("twitter:title")).toBe(title);
  expect(get("og:image")).toMatch(/^https:\/\/peytspencer\.com\/.+/);
  expect(get("referrer")).toBe("no-referrer");
  expect(get("description")).toBeUndefined();
  expect(JSON.stringify(meta)).not.toContain("Zelda");
});

test("mp3 answers Range with 206", async ({ request }) => {
  const res = await request.get(`/api/verse/${tokens.active}/beat/mp3`, {
    headers: { range: "bytes=0-99" },
  });
  expect(res.status()).toBe(206);
  const h = res.headers();
  expect(h["content-range"]).toMatch(/^bytes 0-99\//);
  expect(h["content-length"]).toBe("100");
  expect(h["accept-ranges"]).toBe("bytes");
  expect(h["content-type"]).toContain("audio/");
  expect(h["cache-control"]).toBe("private, max-age=3600");
  expect(h["etag"]).toBeTruthy();
});

test("wav redirects to a presigned storage URL and is not cached", async ({
  request,
}) => {
  const res = await request.get(`/api/verse/${tokens.active}/beat/wav`, {
    maxRedirects: 0,
  });
  expect(res.status()).toBe(302);
  expect(res.headers()["cache-control"]).toBe("no-store");
  const location = new URL(res.headers()["location"]);
  expect(location.host.endsWith(new URL(env.S3_ENDPOINT).host)).toBe(true);
});

test("complete, abort and resume reject keys outside this token's prefix", async ({
  request,
}) => {
  const keys = [
    "drops/1-a.wav",
    `verses/${tokens.off}/1-a.wav`,
    `verses/${tokens.active}x/1-a.wav`,
    `verses/${tokens.active}/`,
  ];
  for (const key of keys) {
    for (const body of [
      {
        action: "complete",
        key,
        uploadId: "u",
        parts: [{ partNumber: 1, etag: "e" }],
        size: 10,
      },
      { action: "abort", key, uploadId: "u" },
      { action: "resume", key, uploadId: "u", size: 10 },
    ]) {
      expect(
        (await post(request, tokens.active, body)).status(),
        `${body.action} ${key}`,
      ).toBe(400);
    }
  }
});

test("create is capped at 1 GB and keys stay under the token", async ({
  request,
}) => {
  expect(
    (
      await post(request, tokens.active, {
        action: "create",
        filename: "a.wav",
        size: 1024 ** 3 + 1,
      })
    ).status(),
  ).toBe(413);
  expect(
    (
      await post(request, tokens.active, {
        action: "create",
        filename: "a.wav",
      })
    ).status(),
  ).toBe(400);
  const res = await post(request, tokens.active, {
    action: "create",
    filename: "../x y.wav",
    size: 10,
    contentType: "text/html",
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.key).toMatch(
    new RegExp(`^verses/${tokens.active}/\\d+-\\.\\._x_y\\.wav$`),
  );
  expect(
    (
      await post(request, tokens.active, {
        action: "abort",
        key: body.key,
        uploadId: body.uploadId,
      })
    ).status(),
  ).toBe(200);
});

type CompleteReply = (n: number) => { status: number } | "drop";

async function mockStorage(page: Page, reply: CompleteReply | number) {
  const calls: string[] = [];
  await page.route(`**/api/verse/${tokens.active}/upload`, async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body.action);
    if (body.action === "create" && !(body.size > 0)) {
      return route.fulfill({ status: 400, json: { error: "Missing size" } });
    }
    if (body.action === "create" || body.action === "resume") {
      return route.fulfill({
        json: {
          key: `verses/${tokens.active}/1-mock.wav`,
          uploadId: "u1",
          partSize: 8 * 1024 * 1024,
          partUrls: ["https://r2.test/part/1"],
          uploadedParts: [],
        },
      });
    }
    if (body.action === "complete") {
      const r =
        typeof reply === "number"
          ? { status: reply }
          : reply(calls.filter((c) => c === "complete").length);
      if (r === "drop") return route.abort("connectionreset");
      return route.fulfill({
        status: r.status,
        json: r.status === 200 ? { ok: true } : { error: "no" },
      });
    }
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("https://r2.test/**", (route) => {
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-expose-headers": "ETag",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({
      status: 200,
      headers: { ...cors, etag: '"abc"' },
      body: "",
    });
  });
  return calls;
}

const tryAgain = (page: Page) =>
  page.locator("label[for=verse-file]", { hasText: /^Try again$/ });

test("a rejected complete ends on Try again, never Got it, and a new pick then succeeds", async ({
  page,
}) => {
  const calls = await mockStorage(page, (n) => ({
    status: n === 1 ? 400 : 200,
  }));
  await page.goto(`/verse/${tokens.active}`);
  const file = { name: "fail.wav", mimeType: "audio/wav", buffer: wav(1) };
  await hydrated(page);
  await page.locator("#verse-file").setInputFiles(file);
  await expect(tryAgain(page)).toBeVisible({ timeout: 8000 });
  expect(calls).toContain("abort");
  await expect(page.getByText("Got it")).toHaveCount(0);
  await expect(page.locator("#verse-file")).toBeEnabled();
  await expect(page.locator("#verse-file")).toHaveValue("");
  await expect(page.locator("[role=status]").first()).toHaveText("Try again");
  await hydrated(page);
  await page.locator("#verse-file").setInputFiles(file);
  await expect(page.getByText(`Got it, ${NAME}.`)).toBeVisible({
    timeout: 8000,
  });
});

test("a zero-byte file ends on Try again, never Got it", async ({ page }) => {
  await mockStorage(page, 200);
  await page.goto(`/verse/${tokens.active}`);
  await hydrated(page);
  await page.locator("#verse-file").setInputFiles({
    name: "empty.wav",
    mimeType: "audio/wav",
    buffer: Buffer.alloc(0),
  });
  await expect(tryAgain(page)).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Got it")).toHaveCount(0);
});

const setDownloads = (n: number) =>
  db().from("verse_invites").update({ downloads: n }).eq("token", tokens.dl);
const countOf = async () =>
  (
    await db()
      .from("verse_invites")
      .select("downloads")
      .eq("token", tokens.dl)
      .single()
  ).data!.downloads;

test("the third wav download is 404 and HEAD never counts", async ({
  request,
}) => {
  await setDownloads(0);
  const url = `/api/verse/${tokens.dl}/beat/wav`;
  const get = () => request.get(url, { maxRedirects: 0 });
  expect((await request.head(url)).status()).toBe(405);
  expect(await countOf()).toBe(0);
  expect((await get()).status()).toBe(302);
  expect(await countOf()).toBe(1);
  expect((await get()).status()).toBe(302);
  expect(await countOf()).toBe(2);
  expect((await get()).status()).toBe(404);
  expect((await request.head(url)).status()).toBe(405);
  expect(await countOf()).toBe(2);
  const mp3 = await request.get(`/api/verse/${tokens.dl}/beat/mp3`, {
    headers: { range: "bytes=0-9" },
  });
  expect(mp3.status()).toBe(206);
  expect(await countOf()).toBe(2);
});

test("the download button disappears at the cap and returns after a reset", async ({
  page,
}) => {
  const link = page.getByRole("link", { name: "Download the beat" });
  await page.route(`**/api/verse/${tokens.dl}/beat/wav`, (route) =>
    route.fulfill({
      status: 200,
      headers: {
        "content-type": "audio/wav",
        "content-disposition": 'attachment; filename="x.wav"',
      },
      body: "x",
    }),
  );
  await setDownloads(1);
  await page.goto(`/verse/${tokens.dl}`);
  await expect(link).toBeVisible();
  const download = page.waitForEvent("download", { timeout: 15000 });
  await link.click();
  await download;
  await expect(link).toHaveCount(0);
  await setDownloads(2);
  await page.reload();
  await expect(page.getByText("Upload your verse")).toBeVisible();
  await expect(link).toHaveCount(0);
  await setDownloads(0);
  await page.reload();
  await expect(link).toBeVisible();
});

type Hook = {
  ready: boolean;
  playing: boolean;
  audible: string;
  beat: number;
  orig: number;
  position: number;
  samples: { beat: number; orig: number } | null;
  channels: { beat: number; orig: number } | null;
  sampleRate: number | null;
  memoryBytes: number;
};

const hydrated = (page: Page) =>
  page.waitForFunction(
    () =>
      typeof (window as unknown as { __verseAudio?: unknown }).__verseAudio ===
      "function",
  );

const audioState = (page: Page) =>
  page.evaluate(() => {
    const hook = (window as unknown as { __verseAudio?: () => unknown })
      .__verseAudio;
    return hook ? hook() : { ready: false, playing: false };
  }) as Promise<Hook>;

const captured = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __starts: Start[] }).__starts,
  );

const alignedPairAfter = async (page: Page, before: number) => {
  await expect
    .poll(async () => (await captured(page)).length, { timeout: 15000 })
    .toBeGreaterThanOrEqual(before + 2);
  const all = await captured(page);
  const [a, b] = all.slice(-2);
  expect(a.when).toBe(b.when);
  expect(a.offset).toBe(b.offset);
  expect(a.id).not.toBe(b.id);
  return a;
};

test.describe("Vocals switch and cover tap", () => {
  test.setTimeout(60000);
  const playButton = (page: Page) =>
    page.getByRole("button", { name: "Play the instrumental" });
  const vocals = (page: Page) =>
    page.getByRole("switch", { name: "With vocals" });
  const ready = (page: Page) =>
    expect
      .poll(async () => (await audioState(page)).ready, { timeout: 30000 })
      .toBe(true);

  test("cover tap plays both sources together and pauses, and a switch while paused stays paused", async ({
    page,
  }) => {
    await page.goto(`/verse/${tokens.dl}`);
    await expect(vocals(page)).toHaveAttribute("aria-checked", "false");
    await expect(playButton(page)).toHaveCount(1);
    await ready(page);
    const st = await audioState(page);
    expect(st.samples!.beat).toBeGreaterThan(44100 * 30);
    expect(st.samples!.orig).toBeGreaterThan(44100 * 30);
    console.log(
      `decoded samples beat ${st.samples!.beat} orig ${st.samples!.orig} rate ${st.sampleRate} channels ${st.channels!.beat}/${st.channels!.orig} bytes ${st.memoryBytes}`,
    );

    await page.getByRole("button", { name: "Play from the cover art" }).click();
    const first = await alignedPairAfter(page, 0);
    expect(first.offset).toBe(0);
    await expect
      .poll(async () => (await audioState(page)).position, { timeout: 15000 })
      .toBeGreaterThan(0.3);
    expect((await audioState(page)).playing).toBe(true);
    const session = await page.evaluate(
      () =>
        (navigator as Navigator & { audioSession?: { type: string } })
          .audioSession?.type,
    );
    if (session !== undefined) expect(session).toBe("playback");

    await page
      .getByRole("button", { name: "Pause from the cover art" })
      .click();
    await expect.poll(async () => (await audioState(page)).playing).toBe(false);
    const count = (await captured(page)).length;

    await vocals(page).click();
    await expect(vocals(page)).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await audioState(page)).audible).toBe("orig");
    expect((await audioState(page)).playing).toBe(false);
    expect((await captured(page)).length).toBe(count);
  });

  test("seeks restart both sources aligned and a vocals switch does not restart them", async ({
    page,
  }) => {
    await page.goto(`/verse/${tokens.dl}`);
    await ready(page);
    await playButton(page).click();
    await alignedPairAfter(page, 0);

    let withVocals = false;
    for (const target of [30, 100, 50]) {
      const count = (await captured(page)).length;
      await vocals(page).click();
      withVocals = !withVocals;
      await expect
        .poll(async () => (await audioState(page)).audible)
        .toBe(withVocals ? "orig" : "beat");
      expect((await captured(page)).length).toBe(count);

      await page.locator("input[type=range]").fill(String(target));
      const pair = await alignedPairAfter(page, count);
      expect(pair.offset).toBeCloseTo(target, 3);
    }
    expect((await audioState(page)).playing).toBe(true);

    await page
      .getByRole("button", { name: "Pause from the cover art" })
      .click();
    await expect.poll(async () => (await audioState(page)).playing).toBe(false);
    const count = (await captured(page)).length;
    await page.getByRole("button", { name: "Play from the cover art" }).click();
    const resumed = await alignedPairAfter(page, count);
    expect(resumed.offset).toBeGreaterThan(49);
  });

  test("the crossfade keeps beat squared plus original squared near one", async ({
    page,
  }) => {
    await page.goto(`/verse/${tokens.dl}`);
    await ready(page);
    await playButton(page).click();
    await expect.poll(async () => (await audioState(page)).playing).toBe(true);
    await vocals(page).click();
    const worst = await page.evaluate(async () => {
      const hook = (window as unknown as { __verseAudio: () => Hook })
        .__verseAudio;
      let w = 0;
      const end = performance.now() + 800;
      while (performance.now() < end) {
        const s = hook();
        w = Math.max(w, Math.abs(s.beat ** 2 + s.orig ** 2 - 1));
        await new Promise((r) => requestAnimationFrame(r));
      }
      return w;
    });
    expect(worst, `worst energy error ${worst}`).toBeLessThan(0.03);
    const end = await audioState(page);
    expect(end.audible).toBe("orig");
    expect(end.orig).toBeGreaterThan(0.99);
    expect(end.beat).toBeLessThan(0.01);
  });

  test("a failed load shows one line, clears the spinner, and the next tap plays", async ({
    page,
  }) => {
    let fail = true;
    await page.route("**/api/audio/*", (route) =>
      fail ? route.fulfill({ status: 500, body: "x" }) : route.continue(),
    );
    await page.goto(`/verse/${tokens.dl}`);
    const message = page.getByText(
      "Couldn't load the song. Tap play to try again.",
    );
    await expect(message).toBeVisible({ timeout: 30000 });
    await page.getByRole("button", { name: "Play from the cover art" }).click();
    await expect(message).toBeVisible();
    await expect(page.locator("svg .animate-spin")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "Play from the cover art" }).click();
    await expect
      .poll(async () => (await audioState(page)).position, { timeout: 30000 })
      .toBeGreaterThan(0.3);
    await expect(message).toHaveCount(0);
  });

  test("a suspended context returns the button to play, and the next tap plays both in sync", async ({
    page,
  }) => {
    await page.goto(`/verse/${tokens.dl}`);
    await ready(page);
    await playButton(page).click();
    await expect
      .poll(async () => (await audioState(page)).position)
      .toBeGreaterThan(0.3);
    const count = (await captured(page)).length;
    await page.evaluate(() =>
      (window as unknown as { __verseCtx: () => AudioContext })
        .__verseCtx()
        .suspend(),
    );
    await expect(playButton(page)).toBeVisible({ timeout: 5000 });
    expect((await audioState(page)).playing).toBe(false);
    await playButton(page).click();
    const pair = await alignedPairAfter(page, count);
    expect(pair.offset).toBeGreaterThan(0);
    await expect
      .poll(async () => (await audioState(page)).position)
      .toBeGreaterThan(pair.offset + 0.3);
  });

  test("mediaSession play while playing does not restart", async ({ page }) => {
    await page.addInitScript(() => {
      const handlers: Record<string, () => void> = {};
      (window as unknown as { __ms: typeof handlers }).__ms = handlers;
      const ms = navigator.mediaSession;
      const set = ms.setActionHandler.bind(ms);
      ms.setActionHandler = (action, handler) => {
        handlers[action] = handler as () => void;
        set(action, handler);
      };
    });
    await page.goto(`/verse/${tokens.dl}`);
    await ready(page);
    await playButton(page).click();
    await expect
      .poll(async () => (await audioState(page)).position)
      .toBeGreaterThan(0.5);
    const before = await audioState(page);
    const count = (await captured(page)).length;
    await page.evaluate(() =>
      (window as unknown as { __ms: Record<string, () => void> }).__ms.play(),
    );
    await expect
      .poll(async () => (await audioState(page)).position)
      .toBeGreaterThan(before.position + 0.3);
    expect((await captured(page)).length).toBe(count);
  });

  test("on a narrow screen a tap at the far left of the Vocals row toggles it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`/verse/${tokens.dl}`);
    await expect(vocals(page)).toHaveAttribute("aria-checked", "false");
    const box = await vocals(page).boundingBox();
    const column = await page.locator("time").first().boundingBox();
    expect(box!.width).toBeGreaterThan(column!.width);
    await vocals(page).click({ position: { x: 10, y: box!.height / 2 } });
    await expect(vocals(page)).toHaveAttribute("aria-checked", "true");
    await vocals(page).click({ position: { x: 10, y: box!.height / 2 } });
    await expect(vocals(page)).toHaveAttribute("aria-checked", "false");
  });
});

test("anonymous visitors get nothing from the admin page or API", async ({
  request,
}) => {
  const html = await (await request.get("/admin/verses")).text();
  expect(html).not.toContain(tokens.active);
  expect(html).not.toContain("Zelda");
  expect(
    (
      await request.post("/api/admin/verses", {
        data: { name: "a", song: "best-foot-forward", line: "b" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.patch("/api/admin/verses", {
        data: { token: tokens.active, active: false },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.patch("/api/admin/verses", {
        data: { token: tokens.active, resetDownloads: true },
      })
    ).status(),
  ).toBe(401);
});

test("repeated 500s on complete end on Try again, never Got it", async ({
  page,
}) => {
  await page.clock.install();
  const calls = await mockStorage(page, 500);
  await page.goto(`/verse/${tokens.active}`);
  await page
    .locator("#verse-file")
    .setInputFiles({ name: "five.wav", mimeType: "audio/wav", buffer: wav(1) });
  for (
    let i = 0;
    i < 60 && (await page.locator("[role=progressbar]").count()) > 0;
    i++
  ) {
    await page.clock.runFor(4000);
    await page.waitForTimeout(100);
  }
  await expect(page.locator("[role=progressbar]")).toHaveCount(0);
  await expect(tryAgain(page)).toBeVisible();
  expect(calls.filter((c) => c === "complete")).toHaveLength(5);
  await expect(page.getByText("Got it")).toHaveCount(0);
  await expect(page.locator("#verse-file")).toBeEnabled();
  await expect(page.locator("#verse-file")).toHaveValue("");
});

test("a network drop mid-upload recovers to Got it", async ({ page }) => {
  test.setTimeout(30000);
  const calls = await mockStorage(page, (n) =>
    n <= 2 ? "drop" : { status: 200 },
  );
  await page.goto(`/verse/${tokens.active}`);
  await hydrated(page);
  await page.locator("#verse-file").setInputFiles({
    name: "flaky.wav",
    mimeType: "audio/wav",
    buffer: wav(1),
  });
  await expect(page.getByText(`Got it, ${NAME}.`)).toBeVisible({
    timeout: 20000,
  });
  expect(calls.filter((c) => c === "complete")).toHaveLength(3);
  await expect(page.getByRole("switch", { name: "With vocals" })).toBeVisible();
  await expect(page.getByText("Hear the original")).toHaveCount(0);
});

test("a lost complete response still ends on Got it with one object, one create, one email", async ({
  page,
}) => {
  test.setTimeout(60000);
  const file = wav(2);
  const actions: string[] = [];
  let dropped = false;
  await page.route(`**/api/verse/${tokens.active}/upload`, async (route) => {
    const action = route.request().postDataJSON().action;
    actions.push(action);
    if (action === "complete" && !dropped) {
      dropped = true;
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  await page.goto(`/verse/${tokens.active}`);
  await hydrated(page);
  await page.locator("#verse-file").setInputFiles({
    name: "my verse.wav",
    mimeType: "audio/wav",
    buffer: file,
  });
  await expect(page.getByText(`Got it, ${NAME}.`)).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByText("my verse.wav")).toBeVisible();
  expect(dropped).toBe(true);
  expect(actions.filter((a) => a === "create")).toHaveLength(1);
  expect(actions).toContain("resume");
  const keys = await listKeys(`verses/${tokens.active}/`);
  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatch(/\/\d+-my_verse\.wav$/);
  const head = await s3.send(
    new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: keys[0] }),
  );
  expect(head.ContentLength).toBe(file.length);
  expect(head.ContentType).toBe("audio/wav");
  expect(await listKeys("drops/" + keys[0].split("/").pop())).toHaveLength(0);
});
