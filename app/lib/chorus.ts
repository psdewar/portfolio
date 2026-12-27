import "server-only";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { getFixtureMode } from "./dev-data/mode";
import { fixtureFor } from "./dev-data/fixtures";

const CHORUS_API = process.env.SCHEDULE_API_URL || "https://live.peytspencer.com";

export const CHORUS_TOKEN = process.env.SCHEDULE_API_TOKEN;

export const chorusTag = (resource: string) => `chorus:${resource}`;

// Draws a saved show's link preview ahead of the first share. It calls the
// picture route so no other function has to bundle a browser; the throwaway
// query skips the CDN's copy of the old picture.
function warmShowPicture(init: RequestInit, saved: Response) {
  const site = process.env.OG_BASE_URL || "https://peytspencer.com";
  try {
    after(async () => {
      try {
        const sent = JSON.parse(String(init.body));
        const created = init.method === "POST" ? await saved.json() : null;
        const slug = created?.slug ?? sent.newSlug ?? sent.slug;
        if (!slug) return;
        await fetch(new URL(`/api/og/rsvp/${encodeURIComponent(slug)}?warm=${Date.now()}`, site), {
          redirect: "manual",
          signal: AbortSignal.timeout(20000),
        });
      } catch (error) {
        console.error("Show picture warm failed:", error);
      }
    });
  } catch {
    // after() throws outside a request; the first share draws the picture instead.
  }
}

export async function chorusFetch(resource: string, init: RequestInit = {}) {
  const verb = (init.method ?? "GET").toUpperCase();
  if (verb === "GET" || verb === "HEAD") {
    const fixture = await getFixtureMode();
    if (fixture) {
      return new Response(JSON.stringify(fixtureFor(resource, fixture)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
  }
  const headers = new Headers(init.headers);
  if (CHORUS_TOKEN) headers.set("Authorization", `Bearer ${CHORUS_TOKEN}`);
  const res = await fetch(`${CHORUS_API}/chorus/${resource}`, { ...init, headers });
  const method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && res.ok) {
    revalidateTag(chorusTag(resource), { expire: 0 });
    if (resource === "shows" && (method === "POST" || method === "PATCH")) {
      warmShowPicture(init, res.clone());
    }
  }
  return res;
}

// Public reads of show data go through chorusRead: cached, and refreshed by tag after a
// write through chorusFetch. Uncached chorusFetch / chorusList are for admin reads and
// read-before-write.
export function chorusRead(
  resource: string,
  revalidateSeconds = 60,
  init: RequestInit = {},
) {
  return chorusFetch(resource, {
    ...init,
    next: { revalidate: revalidateSeconds, tags: [chorusTag(resource)] },
  });
}

export async function chorusList<T>(resource: string): Promise<T[]> {
  try {
    const res = await chorusFetch(resource, { cache: "no-store" });
    if (!res.ok) {
      console.error(`[${resource}] GET failed:`, res.status, await res.text());
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error(`[${resource}] GET error:`, error);
    return [];
  }
}
