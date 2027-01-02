import { test, expect, type Locator, type Page } from "@playwright/test";
import { seedDevTools } from "./helpers";
import { muteBrowserAudio } from "./helpers/mute";

// Video in a web view with inline playback off, next to a normal phone. play() is stubbed (no media is
// fetched or heard) and behaves as iOS does: the first element to play takes the player, any other one
// plays underneath it.
function fakeVideo(inline: boolean) {
  type V = HTMLVideoElement & { on?: boolean };
  const playing = new Set<V>();
  let full: V | null = null;
  const w = window as unknown as { video: unknown };
  const log = { plays: 0, broken: [] as string[] };
  const ids = new Map<V, number>();
  let refuse = false;
  // As on iOS: after webkitExitFullscreen() the player is still on screen for a moment, though the page
  // already reads not full screen. Touching the element's source then leaves it there, black, for good.
  let closing: V | null = null;
  let wait = 300;
  // Also as on iOS: play() takes the player, but the page reads full screen only once it is up.
  let shown: V | null = null;
  const slide = (v: V | null) => v?.closest<HTMLElement>("[data-slide]")?.dataset.slide ?? null;
  const proto = HTMLVideoElement.prototype as V & Record<string, unknown>;
  Object.defineProperty(proto, "paused", { configurable: true, get(this: V) { return !this.on; } });
  proto.pause = function (this: V) {
    if (!this.on) return;
    this.on = false;
    playing.delete(this);
    this.dispatchEvent(new Event("pause"));
  };
  proto.play = function (this: V) {
    if (refuse) {
      refuse = false;
      return Promise.reject(new DOMException("refused", "NotAllowedError"));
    }
    log.plays++;
    if (!ids.has(this)) ids.set(this, ids.size + 1);
    this.on = true;
    playing.add(this);
    if (!inline) {
      if (!full) {
        full = this;
        setTimeout(present);
      }
      if (playing.size > 1) log.broken.push("two elements playing");
      if (full !== this) log.broken.push("playing outside the full screen player");
    }
    this.dispatchEvent(new Event("playing"));
    return Promise.resolve();
  };
  const present = () => {
    if (!full || shown === full) return;
    shown = full;
    full.dispatchEvent(new Event("webkitbeginfullscreen"));
  };
  const close = () => {
    const v = full;
    full = shown = null;
    v?.dispatchEvent(new Event("webkitendfullscreen"));
  };
  if (!inline) {
    const match = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(-webkit-video-playable-inline)" ? match("not all") : match(q));
    proto.webkitSupportsPresentationMode = (mode: string) => mode !== "inline";
    proto.webkitExitFullscreen = function (this: V) {
      if (full !== this || closing) return;
      closing = this;
      setTimeout(() => {
        if (closing !== this) return;
        closing = null;
        close();
      }, wait);
    };
    Object.defineProperty(proto, "webkitDisplayingFullscreen", { configurable: true, get(this: V) { return shown === this && closing !== this; } });
    const stick = (v: V) => {
      if (closing === v) closing = null;
    };
    const media = HTMLMediaElement.prototype;
    const src = Object.getOwnPropertyDescriptor(media, "src")!;
    Object.defineProperty(proto, "src", {
      configurable: true,
      get: src.get,
      set(this: V, value: string) {
        stick(this);
        src.set!.call(this, value);
      },
    });
    proto.removeAttribute = function (this: V, name: string) {
      if (name === "src") stick(this);
      Element.prototype.removeAttribute.call(this, name);
    };
    proto.load = function (this: V) {
      stick(this);
      media.load.call(this);
    };
  }
  w.video = {
    log,
    state: () => ({ playing: playing.size, full: !!full, slide: slide([...playing][0] ?? null) }),
    done: close,
    // Which element plays, and what it holds.
    now: () => {
      const v = [...playing][0];
      return { id: ids.get(v), src: v.getAttribute("src") };
    },
    loaded: () => document.querySelectorAll("video[src]").length,
    refuse: () => void (refuse = true),
    slow: (ms: number) => void (wait = ms),
    fail: () => void [...playing][0].dispatchEvent(new Event("error")),
    end: () => {
      present(); // a clip cannot end before its player is up
      const v = [...playing][0];
      v.on = false;
      playing.delete(v);
      v.dispatchEvent(new Event("ended"));
    },
  };
}

type Now = { id: number; src: string };
type Fake = {
  log: { plays: number; broken: string[] };
  state: () => unknown;
  now: () => Now;
  loaded: () => number;
  done: () => void;
  end: () => void;
  refuse: () => void;
  fail: () => void;
  slow: (ms: number) => void;
};
const fake = <T>(page: Page, fn: (v: Fake) => T) =>
  page.evaluate(`(${fn})(window.video)`) as Promise<T>;
const state = (page: Page) => fake(page, (v) => v.state());
const plays = (page: Page) => fake(page, (v) => v.log.plays);
const broken = (page: Page) => fake(page, (v) => v.log.broken);
const done = (page: Page) => fake(page, (v) => v.done());
const end = (page: Page) => fake(page, (v) => v.end());
const now = (page: Page) => fake(page, (v) => v.now());
const loaded = (page: Page) => fake(page, (v) => v.loaded());
const refuse = (page: Page) => fake(page, (v) => v.refuse());
const fail = (page: Page) => fake(page, (v) => v.fail());
const slow = (page: Page, ms: number) => page.evaluate((n) => (window as unknown as { video: Fake }).video.slow(n), ms);

const IDLE = { playing: 0, full: false, slide: null };
const inPlayer = (slide: number) => ({ playing: 1, full: true, slide: String(slide) });
const glyph = (page: Page, slide: number) => page.locator(`[data-slide="${slide}"]`).getByRole("button", { name: /^Play / });

async function swipeTo(page: Page, slide: number) {
  await page.locator('[data-slide="0"]').evaluate((el, i) => {
    el.parentElement!.scrollTop = i * el.parentElement!.clientHeight;
  }, slide);
}

async function standsOn(page: Page, slide: number | Locator) {
  const el = typeof slide === "number" ? page.locator(`[data-slide="${slide}"]`) : slide;
  await expect(el).toBeInViewport({ ratio: 0.9, timeout: 15000 });
}

async function open(page: Page, path: string, inline: boolean) {
  await page.addInitScript(fakeVideo, inline);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  // React streams the page in a hidden copy; wait until the visible feed is the only one.
  await expect(page.locator("[hidden] [data-slide]")).toHaveCount(0);
}

test.use({ actionTimeout: 15000, navigationTimeout: 60000 });
test.describe.configure({ timeout: 90000 });

test.beforeEach(async ({ page, context }) => {
  await seedDevTools(page);
  await muteBrowserAudio(context);
  await context.route(/posthog|\/ingest\//, (r) => r.abort());
  await context.route(/\.(mp4|mov|webm)(\?|$)/, () => {});
});

// `first` is the first clip's slide; home has the photo before it. Three clips, then the choice slide.
for (const { path, first } of [
  { path: "/", first: 1 },
  { path: "/watch", first: 0 },
]) {
  test(`without inline playback ${path} plays only on a tap`, async ({ page }) => {
    await open(page, path, false);
    await standsOn(page, first); // home leaves its photo after a few seconds
    await expect(glyph(page, first)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1000);
    expect(await plays(page)).toBe(0);
    await expect(page.getByRole("button", { name: /Turn sound/ })).toHaveCount(0);

    await swipeTo(page, first + 1);
    await expect(glyph(page, first + 1)).toBeVisible();
    expect(await plays(page)).toBe(0);

    const [at, nextSlide, card] = [first + 1, first + 2, first + 3];
    await glyph(page, at).click();
    expect(await state(page)).toEqual(inPlayer(at));
    const one = await now(page);
    const sources = await loaded(page);

    // The next clip goes into the element already in the player, and the feed moves under it.
    await end(page);
    await standsOn(page, nextSlide);
    await page.waitForTimeout(500);
    expect(await state(page)).toEqual(inPlayer(at));
    const two = await now(page);
    expect(two.id).toBe(one.id);
    expect(two.src).not.toBe(one.src);
    expect(await loaded(page)).toBe(sources);

    // Done lands on the watched clip, and each slide still plays its own.
    await done(page);
    await expect.poll(() => state(page)).toEqual(IDLE);
    await page.waitForTimeout(1000);
    await standsOn(page, nextSlide);
    expect(await state(page)).toEqual(IDLE);
    await glyph(page, nextSlide).click();
    expect((await now(page)).src).toBe(two.src);
    await done(page);
    await swipeTo(page, at);
    await glyph(page, at).click();
    expect(await now(page)).toEqual(one);

    // A refused play, then a clip that fails to load: the player closes on that slide.
    for (const breaks of ["refused", "failed"]) {
      if (breaks === "refused") await refuse(page);
      await end(page);
      if (breaks === "failed") await fail(page);
      await standsOn(page, nextSlide);
      await expect.poll(() => state(page)).toEqual(IDLE);
      await expect(glyph(page, nextSlide)).toBeVisible();
      await swipeTo(page, at);
      await glyph(page, at).click();
      expect(await now(page)).toEqual(one);
    }

    // A tap on another slide while the player is still closing starts nothing.
    await slow(page, 1500);
    await end(page);
    await fail(page);
    await swipeTo(page, at);
    const before = await plays(page);
    await glyph(page, at).click();
    expect(await plays(page)).toBe(before);
    await expect.poll(() => state(page)).toEqual(IDLE);
    await slow(page, 300);
    await glyph(page, at).click();

    // The choice slide is not a clip: the player closes on it.
    await end(page);
    await end(page);
    await standsOn(page, card);
    await expect(page.locator(`[data-slide="${card}"]`).getByRole("button", { name: "Continue watching" })).toBeVisible();
    await expect.poll(() => state(page)).toEqual(IDLE);
    expect(await broken(page)).toEqual([]);
  });

  test(`a normal phone autoplays ${path}`, async ({ page }) => {
    await open(page, path, true);
    await expect.poll(() => state(page), { timeout: 20000 }).toEqual({ playing: 1, full: false, slide: String(first) });
    await expect(page.getByRole("button", { name: "Turn sound on" })).toBeVisible();
    await expect(glyph(page, first)).toHaveCount(0);
    await end(page);
    await expect.poll(() => state(page)).toEqual({ playing: 1, full: false, slide: String(first + 1) });
  });
}

const tile = (page: Page) => page.locator('figure button[aria-label^="Play "]').first();
const dialog = (page: Page) => page.getByRole("dialog", { name: "Clip viewer" });
// A tap before hydration does nothing, so tap until the dialog is up.
const openTile = (page: Page) =>
  expect(async () => {
    if (!(await dialog(page).isVisible())) await tile(page).click();
    await expect(dialog(page)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });

test("without inline playback a tile dialog starts in the player, goes on, and Done stops it", async ({ page }) => {
  await open(page, "/book", false);
  await expect(tile(page)).toBeVisible();
  await page.waitForTimeout(3000);
  expect(await plays(page)).toBe(0);
  await openTile(page);
  await expect.poll(() => state(page)).toMatchObject({ playing: 1, full: true });
  const at = Number(((await state(page)) as { slide: string }).slide);

  const one = await now(page);

  await end(page);
  await standsOn(page, at + 1);
  expect(await state(page)).toEqual(inPlayer(at));
  expect((await now(page)).id).toBe(one.id);
  await done(page);
  await expect.poll(() => state(page)).toEqual(IDLE);
  await standsOn(page, at + 1);
  const play = dialog(page).locator(`[data-slide="${at + 1}"]`).getByRole("button", { name: /^Play / });
  await expect(play).toBeVisible();

  // Closing the dialog closes its player too.
  await play.click();
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => state(page)).toEqual(IDLE);
  expect(await broken(page)).toEqual([]);
});

test("a normal phone plays a tile dialog with sound", async ({ page }) => {
  await open(page, "/book", true);
  await openTile(page);
  await expect.poll(() => state(page)).toMatchObject({ playing: 1, full: false });
  await expect(dialog(page).getByRole("button", { name: "Turn sound off" })).toBeVisible();
});
