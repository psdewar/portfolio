import { test, expect, type Page } from "@playwright/test";

const size = (page: Page, name: string, pressed?: boolean) =>
  page.getByRole("button", { name, exact: true, pressed });
const venmo = (page: Page) => page.getByRole("link", { name: /Venmo/ });

async function pickForest(page: Page) {
  await page.goto("/shop", { waitUntil: "domcontentloaded" });
  await expect(async () => {
    await page.getByRole("button", { name: "Forest", exact: true }).click();
    await expect(size(page, "Forest", true)).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(page.getByRole("img", { name: /Patience tee in Forest/ })).toBeVisible();
}

test.describe("Shop on desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("a shopper picks a tee color and size and pays with the right note", async ({ page }) => {
    await pickForest(page);
    await expect(size(page, "M", true)).toBeVisible();
    await expect(venmo(page)).toHaveAttribute("href", /note=Patience%20tee%20M%20Forest/);

    await size(page, "L").click();
    await expect(size(page, "L", true)).toBeVisible();
    await expect(venmo(page)).toHaveAttribute("href", /note=Patience%20tee%20L%20Forest/);

    await page.getByRole("tab", { name: /Exhibit PSD/ }).click();
    await expect(page.getByRole("tab", { name: /Exhibit PSD/, selected: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Patience tee/, selected: false })).toBeVisible();
    await expect(size(page, "M", true)).toBeVisible();
    await size(page, "S").click();
    await expect(venmo(page)).toHaveAttribute("href", /note=Exhibit%20PSD%20tee%20S%20White/);
    await size(page, "Black").click();
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
    await expect(size(page, "M")).toBeDisabled();
    await expect(venmo(page)).toBeHidden();
  });
});

test.describe("Shop on phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const tee of ["patience", "exhibit"]) {
    test(`the ${tee} tee fits a current phone and scrolls to its buy button on a small one`, async ({ page }) => {
      const buy = page.getByRole("button", { name: /^Buy for/ });
      await page.setViewportSize({ width: 375, height: 553 });
      await page.goto(`/shop?tab=${tee}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("tab").first()).toBeInViewport({ ratio: 1 });
      await buy.scrollIntoViewIfNeeded();
      await expect(size(page, "M")).toBeInViewport({ ratio: 1 });
      await expect(buy).toBeInViewport({ ratio: 1 });

      await page.setViewportSize({ width: 390, height: 664 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(size(page, "M")).toBeInViewport({ ratio: 1 });
      await expect(buy).toBeInViewport({ ratio: 1 });
    });
  }

  test("the Exhibit photo follows the color and the story opens and closes", async ({ page }) => {
    await page.goto("/shop?tab=exhibit", { waitUntil: "domcontentloaded" });
    await expect(async () => {
      await size(page, "Black").click();
      await expect(page.getByRole("img", { name: /Exhibit PSD tee in Black/ })).toBeVisible({ timeout: 500 });
    }).toPass();
    await size(page, "White").click();
    await page.getByRole("img", { name: /Exhibit PSD tee in White/ }).click();
    await expect(page.getByRole("img", { name: /homie Ludger/ })).toBeInViewport();
    const scrollers = await page.locator("main *").evaluateAll(
      (els) => els.filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).length,
    );
    expect(scrollers).toBe(0);
    await page.getByRole("button", { name: "Play the live video" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("banner")).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Close the story" }).click();
    await expect(page.getByRole("button", { name: "Close the story" })).toBeHidden();
    await page.getByRole("button", { name: "Read the story" }).click();
    const photo = page.getByRole("img", { name: /homie Ludger/ });
    await expect(photo).toBeInViewport({ ratio: 0.5 });
    expect((await photo.boundingBox())!.height).toBeGreaterThan(100);
    await page.getByRole("button", { name: "Close the story" }).click();
    await expect(page.getByRole("button", { name: "Buy for $30" })).toBeInViewport({ ratio: 1 });
  });

  test("a shopper buys Medium right away or picks another size first", async ({ page }) => {
    await pickForest(page);
    const sheet = page.getByRole("dialog", { name: "Payment options" });
    await expect(venmo(page)).toBeHidden();
    await page.getByRole("button", { name: "Buy for $45" }).click();
    await expect(sheet.getByText("Forest, Medium")).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();

    await size(page, "L").click();
    await page.getByRole("button", { name: "Buy for $45" }).click();
    await expect(sheet.getByText("Forest, Large")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Pay $45 with your card" })).toBeVisible();
    await expect(venmo(page)).toHaveAttribute("href", /amount=45&note=Patience%20tee%20L%20Forest/);
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole("tab", { name: /Exhibit PSD/ }).click();
    await page.getByRole("button", { name: "Buy for $30" }).click();
    await expect(sheet.getByText("White, Medium")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Pay $31.20 with your card" })).toBeVisible();
    await expect(sheet.getByText("$1.20 processing fee with card")).toBeVisible();
    await expect(venmo(page)).toHaveAttribute("href", /amount=30&note=Exhibit%20PSD%20tee%20M%20White/);
    await sheet.getByRole("button", { name: "Close" }).click();
    await size(page, "Black").click();
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  });
});
