import singles from "../../data/singles.json";
import { TRACK_DATA } from "./tracks";
import { SUPPORTER_CONFIG } from "./supporter-config";

const SUPPORTER_IDS: string[] = SUPPORTER_CONFIG.earlyAccess.trackIds;
const EXTRA_IDS = ["best-foot-forward", "mula-freestyle", "chains-and-whips-freestyle", "wlp-freestyle"];

// Freestyles have no releaseDate in TRACK_DATA (it feeds the player year and SEO)
const FREESTYLE_DATES: Record<string, string> = {
  "mula-freestyle": "2025-11-28",
  "chains-and-whips-freestyle": "2025-07-31",
  "wlp-freestyle": "2021-05-28",
};

const trackDate = (id: string) => TRACK_DATA.find((t) => t.id === id)?.releaseDate ?? FREESTYLE_DATES[id] ?? "";

export const LISTEN_ORDER: string[] = [
  ...SUPPORTER_IDS,
  ...[...EXTRA_IDS, ...singles.filter(Boolean)]
    .filter((id) => !SUPPORTER_IDS.includes(id))
    .sort((a, b) => trackDate(b).localeCompare(trackDate(a))),
].filter((id, i, all) => all.indexOf(id) === i);
