import type { MetadataRoute } from "next";
import projectsData from "../data/projects.json";
import singles from "../data/singles.json";
import { getLegs } from "./fund/legs";
import { getUpcomingShows } from "./lib/shows";
import { rsvpLandingTarget } from "./rsvp/expired-redirect";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = "https://peytspencer.com";
  const [legs, upcoming] = await Promise.all([getLegs(), getUpcomingShows().catch(() => [])]);
  const rsvpRedirects = rsvpLandingTarget(upcoming, new URLSearchParams()) !== null;

  const staticPages = [
    { path: "/", priority: 1.0 },
    { path: "/listen", priority: 0.9 },
    { path: "/live", priority: 0.8 },
    { path: "/support", priority: 0.8 },
    ...(rsvpRedirects ? [] : [{ path: "/rsvp", priority: 0.8 }]),
    { path: "/shop", priority: 0.7 },
    { path: "/moments/gallery", priority: 0.6 },
    { path: "/book", priority: 0.7 },
    { path: "/learn", priority: 0.6 },
    { path: "/resume", priority: 0.6 },
  ];

  const trackSlugs = (singles as string[]).map((slug) => ({
    path: `/${slug}`,
    priority: 0.7,
  }));

  const projectSlugs = Object.values(projectsData)
    .filter((p) => p.slug !== "boise")
    .map((p) => ({
      path: `/fund/${p.slug}`,
      priority: 0.7,
    }));

  const tripSlugs = legs
    .filter((l) => l.fund && upcoming.some((s) => s.leg === l.slug))
    .map((l) => ({ path: `/fund/${l.slug}`, priority: 0.8 }));

  return [...staticPages, ...trackSlugs, ...projectSlugs, ...tripSlugs].map((p) => ({
    url: `${base}${p.path}`,
    changeFrequency: "weekly" as const,
    priority: p.priority,
  }));
}
