export function parseLocalDate(iso: string): Date {
  return new Date(iso + "T00:00:00");
}

// A door time ("7PM", "2:30 pm", "19:00") as 24-hour parts. Unparseable falls back to 7PM.
export function parseDoorTime(t?: string | null): { h: number; m: number } {
  const match = (t || "").trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return { h: 19, m: 0 };
  let h = parseInt(match[1], 10);
  const m = match[2] ? parseInt(match[2], 10) : 0;
  const ap = match[3]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  return { h, m };
}

export function doorTimeMinutes(t?: string | null): number {
  const { h, m } = parseDoorTime(t);
  return h * 60 + m;
}

export function formatEventDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function formatEventDates(isos: string[], withYear = true): string {
  const ds = [...new Set(isos)].sort().map(parseLocalDate);
  const byYear = new Map<number, Date[]>();
  for (const d of ds) byYear.set(d.getFullYear(), [...(byYear.get(d.getFullYear()) ?? []), d]);
  return [...byYear.entries()]
    .map(([year, days]) => {
      const parts: string[] = [];
      days.forEach((d, i) => {
        const month = d.toLocaleDateString("en-US", { month: "long" });
        parts.push(i > 0 && days[i - 1].getMonth() === d.getMonth() ? String(d.getDate()) : `${month} ${d.getDate()}`);
      });
      return withYear ? `${parts.join(" \u00B7 ")}, ${year}` : parts.join(" \u00B7 ");
    })
    .join(" \u00B7 ");
}

export function formatEventDateShort(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function formatMonthDay(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function formatDayMonthDay(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatMonthDayLong(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });
}

export function formatMonthYear(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function formatLongDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "June",
  "July",
  "Aug",
  "Sept",
  "Oct",
  "Nov",
  "Dec",
];

export function shortMonth(iso: string): string {
  return SHORT_MONTHS[parseLocalDate(iso).getMonth()];
}

export function formatShortMonthDay(iso: string): string {
  const d = parseLocalDate(iso);
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatShortDate(iso: string): string {
  const d = parseLocalDate(iso);
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatTimeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ago`;
}

export function todayIn(timeZone: string): string {
  return new Date().toLocaleDateString("en-CA", { timeZone });
}

export function isDatePast(iso: string): boolean {
  return iso < todayIn("Pacific/Honolulu");
}

export function formatCombinedDates(dates: string[]): string {
  if (dates.length === 0) return "";
  const parsed = dates
    .map((d) => parseLocalDate(d))
    .sort((a, b) => a.getTime() - b.getTime());
  const short = (d: Date) => d.toLocaleString("en-US", { weekday: "short" });
  const month = (d: Date) => d.toLocaleString("en-US", { month: "long" });
  const long = (d: Date) => d.toLocaleString("en-US", { weekday: "long" });
  const sameMonth = parsed.every(
    (d) =>
      d.getMonth() === parsed[0].getMonth() &&
      d.getFullYear() === parsed[0].getFullYear(),
  );
  const sameYear = parsed.every(
    (d) => d.getFullYear() === parsed[0].getFullYear(),
  );
  const includeWeekdays = parsed.length <= 3;

  if (parsed.length === 1) {
    return `${long(parsed[0])}, ${month(parsed[0])} ${parsed[0].getDate()}, ${parsed[0].getFullYear()}`;
  }
  if (sameMonth && includeWeekdays) {
    const dayPairs = parsed
      .map((d) => `${short(d)} ${d.getDate()}`)
      .join(" · ");
    return `${dayPairs} · ${month(parsed[0])} ${parsed[0].getFullYear()}`;
  }
  if (sameMonth) {
    return `${month(parsed[0])} ${parsed.map((d) => d.getDate()).join(", ")}, ${parsed[0].getFullYear()}`;
  }
  if (sameYear && includeWeekdays) {
    const parts = parsed.map((d) => `${short(d)}, ${month(d)} ${d.getDate()}`);
    return `${parts.join(" & ")}, ${parsed[0].getFullYear()}`;
  }
  if (sameYear) {
    return `${parsed.map((d) => `${month(d)} ${d.getDate()}`).join(", ")}, ${parsed[0].getFullYear()}`;
  }
  return parsed
    .map(
      (d) =>
        `${includeWeekdays ? short(d) + ", " : ""}${month(d)} ${d.getDate()}, ${d.getFullYear()}`,
    )
    .join(" & ");
}

export function formatNextStream(iso: string): string {
  const date = new Date(iso);
  const options: Intl.DateTimeFormatOptions = {
    timeZone: "America/Los_Angeles",
  };
  const day = date
    .toLocaleDateString("en-US", { ...options, weekday: "short" })
    .toUpperCase();
  const month = date
    .toLocaleDateString("en-US", { ...options, month: "short" })
    .toUpperCase();
  const dayNum = parseInt(
    date.toLocaleDateString("en-US", { ...options, day: "numeric" }),
    10,
  );
  const hour = parseInt(
    date.toLocaleString("en-US", {
      ...options,
      hour: "numeric",
      hour12: false,
    }),
    10,
  );
  const ampm = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${day} ${month} ${dayNum} · ${hour12}${ampm} PT`;
}

function seasonOf(d: Date): { name: string; year: number } {
  const m = d.getMonth();
  const day = d.getDate();
  const y = d.getFullYear();
  if (m < 2 || (m === 2 && day < 20)) return { name: "winter", year: y };
  if (m < 5 || (m === 5 && day < 21)) return { name: "spring", year: y };
  if (m < 8 || (m === 8 && day < 22)) return { name: "summer", year: y };
  if (m < 11 || (m === 11 && day < 21)) return { name: "fall", year: y };
  return { name: "winter", year: y + 1 };
}

export function seasonLabel(dates: string[], today = new Date()): string {
  const sorted = [...dates].sort();
  if (sorted.length === 0) return "";
  const first = seasonOf(parseLocalDate(sorted[0]));
  const last = seasonOf(parseLocalDate(sorted[sorted.length - 1]));
  const now = seasonOf(today);
  if (first.name !== last.name || first.year !== last.year) {
    const [a, b] = [sorted[0], sorted[sorted.length - 1]].map((iso) =>
      parseLocalDate(iso).toLocaleDateString("en-US", { month: "long" }),
    );
    return last.year === now.year
      ? `from ${a} to ${b}`
      : `from ${a} to ${b} ${last.year}`;
  }
  if (first.year === now.year) return `this ${first.name}`;
  if (first.year === now.year - 1) return `last ${first.name}`;
  return `in ${first.name} ${first.year}`;
}

export function formatDateRange(dates: string[], today = new Date()): string {
  const sorted = [...dates].sort();
  if (sorted.length === 0) return "";
  const [first, last] = [sorted[0], sorted[sorted.length - 1]].map(parseLocalDate);
  const month = (d: Date) => d.toLocaleDateString("en-US", { month: "long" });
  const year = last.getFullYear() === today.getFullYear() ? "" : `, ${last.getFullYear()}`;
  if (first.getTime() === last.getTime()) return `${month(first)} ${first.getDate()}${year}`;
  const end =
    month(first) === month(last) && first.getFullYear() === last.getFullYear()
      ? `${last.getDate()}`
      : `${month(last)} ${last.getDate()}`;
  return `${month(first)} ${first.getDate()} to ${end}${year}`;
}

export const isRealIsoDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
