import { test, expect } from "@playwright/test";
import sharp from "sharp";

const PAGES = [
  "/",
  "/book",
  "/fund/south-carolina",
  "/moments",
  "/moments/gallery",
  "/support",
  "/rsvp",
  "/listen",
  "/live",
  "/learn",
  "/shop",
  "/mula-freestyle",
  "/download",
];

// Link preview crawlers get metadata in the head, so ask as one.
test.use({ userAgent: "facebookexternalhit/1.1" });

for (const path of PAGES) {
  test(`sharing ${path} shows a picture`, async ({ request, baseURL }) => {
    // A dev server compiles each page on first request.
    test.setTimeout(60000);
    const html = await (await request.get(path, { timeout: 45000 })).text();
    const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    expect(image).toBeTruthy();
    // A trip picture is drawn on its first request.
    const res = await request.get(image!.replace("https://peytspencer.com", baseURL!), {
      timeout: 45000,
    });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/");

    const declared = (side: string) =>
      Number(html.match(new RegExp(`<meta property="og:image:${side}" content="(\\d+)"`))?.[1]);
    const { width, height } = await sharp(await res.body()).metadata();
    // A trip picture grows with its list of nights, so its page declares no size.
    if (path.startsWith("/fund/")) expect(html).not.toContain("og:image:width");
    else expect([declared("width"), declared("height")]).toEqual([width, height]);
  });
}
