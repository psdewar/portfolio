import { test, expect, type Page } from "@playwright/test";
import { seedDevTools } from "./helpers";

// The live player in a web view with inline playback off, next to a normal phone. play() is stubbed (no
// media is fetched or heard). WebRTC is refused, so the page takes HLS from a playlist with no video.
function fakeVideo(inline: boolean) {
  type V = HTMLVideoElement & { on?: boolean };
  const playing = new Set<V>();
  const log = { plays: 0, muted: true, most: 0 };
  const proto = HTMLVideoElement.prototype as V & Record<string, unknown>;
  Object.defineProperty(proto, "paused", { configurable: true, get(this: V) { return !this.on; } });
  proto.pause = function (this: V) {
    if (!this.on) return;
    this.on = false;
    playing.delete(this);
    this.dispatchEvent(new Event("pause"));
  };
  proto.play = function (this: V) {
    log.plays++;
    log.muted = this.muted;
    this.on = true;
    playing.add(this);
    log.most = Math.max(log.most, playing.size);
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  };
  // A new source leaves the element paused.
  const load = proto.load;
  proto.load = function (this: V) {
    this.on = false;
    playing.delete(this);
    load.call(this);
  };
  if (!inline) {
    const match = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(-webkit-video-playable-inline)" ? match("not all") : match(q));
    proto.webkitSupportsPresentationMode = (mode: string) => mode !== "inline";
  }
  (window as unknown as { video: unknown }).video = {
    state: () => ({ ...log, playing: playing.size }),
    done: () => [...playing][0].dispatchEvent(new Event("webkitendfullscreen")),
    reconnect: () => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    },
  };
}

type State = { plays: number; muted: boolean; most: number; playing: number };
const state = (page: Page) => page.evaluate("window.video.state()") as Promise<State>;
const playButton = (page: Page) => page.locator("button.z-20.bg-black\\/30:not([data-testid])");
const resume = (page: Page) => page.getByTestId("resume-overlay");

async function open(page: Page, inline: boolean) {
  await seedDevTools(page);
  await page.addInitScript(fakeVideo, inline);
  await page.routeWebSocket("**/adlib/ws**", (ws) => ws.close());
  await page.route(/posthog|\/ingest\//, (r) => r.abort());
  await page.route("**/api/live/status**", (r) => r.fulfill({ json: { live: true, since: Date.now(), endedAt: null } }));
  const playlists: string[] = [];
  await page.route(/_aac\//, (r) => {
    if (r.request().url().endsWith("index.m3u8")) playlists.push(r.request().url());
    return r.fulfill({
      contentType: "application/vnd.apple.mpegurl",
      body: "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\nnone.ts\n",
    });
  });
  await page.route(/_opus\/whep/, (r) => r.fulfill({ status: 500, body: "" }));
  await page.goto("/live", { waitUntil: "domcontentloaded" });
  await expect.poll(() => playlists.length, { timeout: 20000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  return playlists;
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, actionTimeout: 10000, navigationTimeout: 60000 });
test.describe.configure({ timeout: 90000 });

test("without inline playback the live page plays only on a tap", async ({ page }) => {
  const playlists = await open(page, false);
  expect((await state(page)).plays).toBe(0);
  await playButton(page).click();
  expect(await state(page)).toMatchObject({ playing: 1, muted: false, plays: 1 });
  await expect(playButton(page)).toHaveCount(0);

  // Done: nothing sounds behind, the button offers it again, and one tap plays with sound.
  await page.evaluate("window.video.done()");
  await expect(resume(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await state(page)).toMatchObject({ playing: 0, plays: 1 });
  await resume(page).click();
  expect(await state(page)).toMatchObject({ playing: 1, muted: false, plays: 2 });

  // A new connection waits for a tap.
  const before = playlists.length;
  await page.evaluate("window.video.reconnect()");
  await expect.poll(() => playlists.length, { timeout: 20000 }).toBeGreaterThan(before);
  await expect(playButton(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await state(page)).toMatchObject({ playing: 0, plays: 2, most: 1 });
});

test("a normal phone autoplays the live page", async ({ page }) => {
  await open(page, true);
  await expect.poll(async () => (await state(page)).playing).toBe(1);
  await expect(playButton(page)).toHaveCount(0);
});
