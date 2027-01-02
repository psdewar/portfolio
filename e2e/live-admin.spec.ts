import { test, expect, type Page, type WebSocketRoute } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { screenStream } from "../app/admin/livestream/status";
import { freshMemory, sustained } from "../app/admin/livestream/alarmRules";

// The signed in live page with every answer and the chat socket faked.
const envFile = path.join(__dirname, "..", ".env.local");
const password =
  process.env.ADMIN_PASSWORD ??
  (fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8").match(/^(?:export )?ADMIN_PASSWORD=(.*)$/m)?.[1] : "");

// The page asks for fresh state every few seconds.
test.describe.configure({ timeout: 60_000 });

const stream = (receiving: boolean) => ({
  signal: null,
  comments: null,
  receiving,
  since: receiving ? Date.now() - 60_000 : null,
  endedAt: null,
  source: receiving,
});

const adminState = () => ({
  settings: { title: "Live", description: "d", privacy: "public", thumbnailUrl: "/thumb.png?t=1", tags: [], notify: false, twitchLabels: [] },
  channels: { main: "Main", practice: "Practice" },
  destinations: { instagram: {}, facebook: {}, twitch: {} },
  facebook: null,
  instagramAuto: false,
  instagramTokens: "",
  twitch: { configured: true, login: "x", reconnect: false },
  youtubeTall: { main: true, practice: true },
  network: { public: [], practice: [] },
  status: { live: stream(false), rehearsal: stream(false) },
});

const comment = (id: number, text: string) => ({ id, ts: Date.now() - 100_000 + id, sub: "v", name: "Viewer", role: "viewer", text });
const thread = (from: number, word: string) => Array.from({ length: 30 }, (_, i) => comment(from + i, `${word} ${i}`));

async function openAdmin(page: Page, state: ReturnType<typeof adminState>, afterSave?: () => boolean) {
  test.skip(!password, "needs ADMIN_PASSWORD");
  const token = createHash("sha256").update(`admin:${password}`).digest("hex");
  await page.context().addCookies([{ name: "admin-auth", value: token, url: test.info().project.use.baseURL! }]);
  const sockets: Record<string, WebSocketRoute> = {};
  const history: Record<string, ReturnType<typeof thread>> = { rehearsal: thread(1, "practice"), live: thread(100, "public") };
  await page.routeWebSocket(/[?&]room=/, (ws) => {
    const room = new URL(ws.url()).searchParams.get("room")!;
    sockets[room] = ws;
    ws.send(JSON.stringify({ type: "history", messages: history[room] }));
  });
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.route("**/thumb.png*", (route) => route.fulfill({ status: 404 }));
  await page.route("**/api/admin/livestream", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ json: { youtube: true } });
    return afterSave && !afterSave() ? route.fulfill({ status: 500, json: { error: "down" } }) : route.fulfill({ json: state });
  });
  await page.goto("/admin/livestream");
  return sockets;
}

const scrollUp = async (page: Page, text: string) => {
  const list = page.getByText(text, { exact: true }).locator("xpath=ancestor::div[contains(@class,'overflow-y-auto')][1]");
  await expect(page.getByText(text, { exact: true })).toBeInViewport();
  await list.evaluate((el) => (el.scrollTop = 0));
  await page.waitForTimeout(200);
};

test("hiding the last comment seen does not make every comment new", async ({ page }) => {
  const state = adminState();
  state.status.live = stream(true);
  const sockets = await openAdmin(page, state);
  await scrollUp(page, "public 29");
  sockets.live.send(JSON.stringify({ type: "hide", id: 129 }));
  sockets.live.send(JSON.stringify({ type: "message", message: comment(200, "just in") }));
  await expect(page.getByRole("button", { name: /new message/ })).toHaveText("1 new message");
  // A cleared chat starts its ids over.
  sockets.live.send(JSON.stringify({ type: "history", messages: [comment(1, "after a clear")] }));
  await expect(page.getByRole("button", { name: /new message/ })).toHaveText("2 new messages");
});

test("going live from rehearsal leaves the rehearsal comments behind", async ({ page }) => {
  const state = adminState();
  state.status.rehearsal = stream(true);
  await openAdmin(page, state);
  await scrollUp(page, "practice 29");
  const box = page.getByRole("textbox", { name: /message|comment/i });
  await box.fill("half typed");
  // A fresh load of the same stream leaves it alone.
  await page.waitForResponse((r) => r.url().endsWith("/api/admin/livestream"), { timeout: 20_000 });
  await expect(box).toHaveValue("half typed");
  state.status.live = stream(true);
  state.status.rehearsal = stream(false);
  await expect(page.getByText("public 29", { exact: true })).toBeAttached({ timeout: 20_000 });
  await expect(page.getByText(/^practice \d+$/)).toHaveCount(0);
});

for (const loads of [true, false]) {
  test(`a replaced thumbnail stays on screen when the next load ${loads ? "answers" : "fails"}`, async ({ page }) => {
    const state = adminState();
    let saved = false;
    let fails = !loads;
    await openAdmin(page, state, () => !(saved && fails));
    // By its text, since phones keep it behind "More".
    const picture = page.getByAltText("Thumbnail preview");
    await expect(picture).toHaveAttribute("src", "/thumb.png?t=1");
    await page.locator("#streamThumbnail").setInputFiles({ name: "new.png", mimeType: "image/png", buffer: Buffer.from("new") });
    await expect(picture).toHaveAttribute("src", /^data:/);
    state.settings.thumbnailUrl = "/thumb.png?t=2";
    saved = true;
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    if (!loads) {
      await expect(picture).toHaveAttribute("src", /^data:/);
      fails = false;
    }
    await expect(picture).toHaveAttribute("src", "/thumb.png?t=2", { timeout: 30_000 });
  });
}

// Stands in for the phone's sound: a test takes it and gives it back. Nothing is heard.
function fakeSound() {
  const sound = { all: [] as FakeContext[], slow: false };
  class FakeContext extends EventTarget {
    state = "suspended";
    taken = false;
    currentTime = 0;
    destination = {};
    constructor() {
      super();
      sound.all.push(this);
    }
    set(state: string) {
      if (this.state === state) return;
      this.state = state;
      this.dispatchEvent(new Event("statechange"));
    }
    resume() {
      if (this.taken || this.state === "closed") return Promise.reject(new Error("no sound"));
      if (sound.slow) setTimeout(() => this.state !== "closed" && this.set("running"), 300);
      else this.set("running");
      return Promise.resolve();
    }
    close() {
      this.set("closed");
      return Promise.resolve();
    }
    createOscillator() {
      return { frequency: { value: 0 }, type: "", connect: (to: unknown) => to, disconnect() {}, start() {}, stop() {} };
    }
    createGain() {
      return { gain: { setValueAtTime() {} }, connect: (to: unknown) => to };
    }
  }
  let hidden = false;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  Object.assign(window, {
    AudioContext: FakeContext,
    phone: {
      // Taken: resume() fails until the phone gives it back.
      take: (state = "interrupted") => {
        const context = sound.all.at(-1)!;
        context.taken = true;
        context.set(state);
      },
      give: () => {
        const context = sound.all.at(-1)!;
        context.taken = false;
        context.set("running");
      },
      slow: () => (sound.slow = true),
      hide: (away: boolean) => {
        hidden = away;
        document.dispatchEvent(new Event("visibilitychange"));
      },
      open: () => sound.all.filter((c) => c.state !== "closed").length,
      made: () => sound.all.length,
    },
  });
}

const phone = (page: Page, call: string) => page.evaluate(`window.phone.${call}`);
const noSound = (page: Page) => page.getByRole("button", { name: /Alarm has no sound/ });
const onLine = (page: Page) => page.getByText("Alarm is on. Keep this screen visible.");

async function alarmOn(page: Page, slow = false) {
  await page.addInitScript(fakeSound);
  await openAdmin(page, adminState());
  const off = page.getByRole("button", { name: /Alarm is off/ });
  await expect(off).toBeVisible();
  if (slow) await phone(page, "slow()");
  await off.click();
  // A computer is asked first.
  const here = page.getByRole("button", { name: "Turn it on here" });
  if (await here.isVisible()) await here.click();
}

test("a moment without sound at the start is not said", async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes("Alarm has no sound")) document.title = "flashed";
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await alarmOn(page, true);
  await expect(onLine(page)).toBeVisible();
  await page.waitForTimeout(2500);
  expect(await page.title()).not.toBe("flashed");
});

test("sound taken by the phone is said, and clears when it comes back", async ({ page }) => {
  await alarmOn(page);
  await expect(onLine(page)).toBeVisible();
  await phone(page, "take()");
  await expect(noSound(page)).toBeVisible();
  await expect(onLine(page)).toHaveCount(0);
  await phone(page, "give()");
  await expect(noSound(page)).toBeHidden();
  await expect(onLine(page)).toBeVisible();
  expect(await phone(page, "made()")).toBe(1);
});

for (const width of [320, 375]) {
  test(`one tap restores sound the phone kept, with nothing moving at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await alarmOn(page);
    const line = onLine(page).locator("xpath=..");
    const height = (await line.boundingBox())!.height;
    await phone(page, 'take("suspended")');
    await expect(noSound(page)).toBeVisible();
    expect((await noSound(page).boundingBox())!.height).toBe(height);
    await noSound(page).click();
    await expect(onLine(page)).toBeVisible();
    await expect(noSound(page)).toBeHidden();
    expect([await phone(page, "made()"), await phone(page, "open()")]).toEqual([2, 1]);
  });
}

test("a hidden page waits to be seen, then says it", async ({ page }) => {
  await alarmOn(page);
  await phone(page, "hide(true)");
  await phone(page, "take()");
  await page.waitForTimeout(2500);
  await expect(noSound(page)).toBeHidden();
  await phone(page, "hide(false)");
  await expect(noSound(page)).toBeVisible();
});

test("a second tap leaves one sound, and turning it off says off", async ({ page }) => {
  await alarmOn(page);
  await phone(page, "take()");
  await phone(page, "slow()");
  await noSound(page).click();
  await noSound(page).click();
  await expect(onLine(page)).toBeVisible();
  expect([await phone(page, "made()"), await phone(page, "open()")]).toEqual([3, 1]);
  await phone(page, 'take("closed")');
  await noSound(page).click();
  await expect(onLine(page)).toBeVisible();
  expect([await phone(page, "made()"), await phone(page, "open()")]).toEqual([4, 1]);
  await phone(page, "take()");
  await expect(noSound(page)).toBeVisible();
  await page.getByRole("button", { name: "Turn off the alarm" }).click();
  await expect(page.getByRole("button", { name: /Alarm is off/ })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(noSound(page)).toHaveCount(0);
  expect(await phone(page, "open()")).toBe(0);
});

const STATES = {
  receiving: { receiving: true },
  dropped: { dropped: true },
  held: { held: true },
  over: { ended: 1 },
  off: {},
};
// The screen's stream, by public (rows) and rehearsal (columns, in the order above). "-": neither is on air.
const SCREEN: Record<keyof typeof STATES, string> = {
  receiving: "PPPPP",
  dropped: "PPPPP",
  held: "RR---",
  over: "RR---",
  off: "RR---",
};

test("which stream the screen is on, for every state of both", () => {
  const names = Object.keys(STATES) as (keyof typeof STATES)[];
  const room = (name: keyof typeof STATES) => ({ ...stream(false), dropped: false, ...STATES[name] });
  for (const picked of [null, "public", "practice"] as const) {
    for (const live of names) {
      names.forEach((rehearsal, i) => {
        const status = { live: room(live), rehearsal: room(rehearsal) } as never;
        // Only with both truly receiving does the pick speak.
        const both = live === "receiving" && rehearsal === "receiving";
        const want = both && picked === "practice" ? "R" : SCREEN[live][i];
        const got = screenStream(status, null, picked);
        expect(got ? (got === "public" ? "P" : "R") : "-", `${live}, ${rehearsal}, ${picked}`).toBe(want);
        for (const ending of ["public", "practice"] as const) expect(screenStream(status, ending, picked)).toBe(ending);
      });
    }
  }
});

test("the alarm watches the public live whichever stream is on screen", () => {
  const state = adminState();
  state.status.live = stream(true);
  state.status.rehearsal = stream(true);
  state.network.public = [{ channel: "facebook", enabled: true, ready: true, relay: { wide: "retrying" }, reported: 1 }] as never;
  const memory = freshMemory();
  const at = Date.now();
  sustained(state as never, false, memory, at);
  (state.network.public as { reported: number }[])[0].reported = 2;
  expect(sustained(state as never, false, memory, at + 120_000).map((p) => p.key)).toContain("live:facebook:off");
});

const banner = (page: Page) => page.getByRole("region", { name: "On air" });
const rehearsing = (page: Page) => banner(page).getByText("Rehearsal", { exact: true });
const nextRead = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/admin/livestream"), { timeout: 20_000 });

// A camera gone past the hold of its End, as the server told it: still dropped.
test("after an ended rehearsal, a public live takes the screen and keeps it", async ({ page }) => {
  const state = adminState();
  state.status.rehearsal = stream(true);
  await openAdmin(page, state);
  await page.route("**/api/admin/livestream/end*", (route) => {
    state.status.rehearsal = { ...stream(false), held: true } as never;
    return route.fulfill({ json: { problems: [] } });
  });
  await banner(page).getByRole("button", { name: "End rehearsal", exact: true }).click();
  await banner(page).getByRole("button", { name: "End rehearsal now" }).click();
  await expect(banner(page)).toHaveCount(0, { timeout: 20_000 });
  state.status.live = stream(true);
  await expect(banner(page)).toBeVisible({ timeout: 20_000 });
  state.status.rehearsal = { ...stream(false), dropped: true } as never;
  await nextRead(page);
  await nextRead(page);
  await expect(rehearsing(page)).toHaveCount(0);
});

test("Settings can look at the other stream, and the screen stays on the public live", async ({ page }) => {
  const state = adminState();
  state.status.live = stream(true);
  await openAdmin(page, state);
  await banner(page).getByRole("button", { name: "Settings" }).click();
  await page.getByText("Rehearsal", { exact: true }).first().click();
  await expect(page.getByRole("radio", { name: /Rehearsal/ })).toBeChecked();
  await page.getByRole("button", { name: "Back to on air" }).click();
  await expect(banner(page)).toBeVisible();
  await expect(rehearsing(page)).toHaveCount(0);
});

// A rehearsal ended on this page, then the public live on air after it.
async function liveAfterRehearsal(page: Page) {
  const state = adminState();
  state.status.rehearsal = stream(true);
  await openAdmin(page, state);
  await page.route("**/api/admin/livestream/end*", (route) => {
    state.status.rehearsal = { ...stream(false), held: true } as never;
    return route.fulfill({ json: { problems: [] } });
  });
  await banner(page).getByRole("button", { name: "End rehearsal", exact: true }).click();
  await banner(page).getByRole("button", { name: "End rehearsal now" }).click();
  await expect(banner(page)).toHaveCount(0, { timeout: 20_000 });
  state.status.live = stream(true);
  await expect(banner(page)).toBeVisible({ timeout: 20_000 });
  await expect(rehearsing(page)).toHaveCount(0);
  return state;
}
const liveTab = (page: Page) => page.getByRole("radio", { name: /^Live/ });
const rehearsalTab = (page: Page) => page.getByRole("radio", { name: /Rehearsal/ });

test("a live ended on another device leaves the page on it, and a reload keeps it", async ({ page }) => {
  const state = await liveAfterRehearsal(page);
  state.status.live = { ...stream(false), held: true } as never;
  await expect(banner(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(liveTab(page)).toBeChecked();
  // The hold of its End is over: only the rehearsal is still held.
  state.status.live = stream(false);
  await page.reload();
  await expect(liveTab(page)).toBeChecked();
  // A pick made now counts, after a reload too.
  await page.getByText("Rehearsal", { exact: true }).first().click();
  await expect(rehearsalTab(page)).toBeChecked();
  await nextRead(page);
  await page.reload();
  await expect(rehearsalTab(page)).toBeChecked();
});

test("a live whose camera stays gone keeps the screen and its End while the alarm rings for it", async ({ page }) => {
  // The reads slow down and the alarm waits before it speaks.
  test.setTimeout(150_000);
  const state = await liveAfterRehearsal(page);
  state.status.live = { ...stream(false), dropped: true } as never;
  await expect(banner(page).getByText("Camera stopped", { exact: true }).last()).toBeVisible({ timeout: 30_000 });
  // Ten minutes on, the server no longer calls it dropped.
  state.status.live = { ...stream(false), dropped: false } as never;
  await nextRead(page);
  await nextRead(page);
  await expect(rehearsing(page)).toHaveCount(0);
  await expect(banner(page).getByRole("button", { name: "End live", exact: true })).toBeVisible();
  await page.route("**/api/admin/livestream/end*", (route) => {
    state.status.live = { ...stream(false), held: true } as never;
    return route.fulfill({ json: { problems: [] } });
  });
  await banner(page).getByRole("button", { name: "End live", exact: true }).click();
  await banner(page).getByRole("button", { name: "End live now" }).click();
  await expect(banner(page)).toHaveCount(0, { timeout: 20_000 });
  await expect(liveTab(page)).toBeChecked();
  await expect(page.getByText(/Camera stopped/)).toHaveCount(0);
});

test("the show timer keeps counting while the chat server is away", async ({ page }) => {
  const state = adminState();
  state.status.live = stream(true);
  await openAdmin(page, state);
  const time = banner(page).getByLabel("Time on air");
  await expect(time).toHaveText(/^01:/);
  state.status.live = { ...stream(false), unreachable: true } as never;
  await expect(banner(page).getByText(/Can't check the rest/)).toBeVisible({ timeout: 20_000 });
  await expect(time).toHaveText(/^01:/);
  const then = await time.textContent();
  await expect(time).not.toHaveText(then!);
  // Back, and the camera gone: no time for a stream that is not on.
  state.status.live = { ...stream(false), dropped: true } as never;
  await expect(time).toHaveText("", { timeout: 20_000 });
  state.status.live = { ...stream(false), unreachable: true } as never;
  await nextRead(page);
  await expect(time).toHaveText("");
});
