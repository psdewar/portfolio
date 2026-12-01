import { SECTION_LABEL } from "../components/section-label";

export const BRING = [
  "My own sound system, or I plug into yours",
  "30-minute setup",
  "W-9 and performance agreement",
  "Time after the show for photos",
];

export default function IBring() {
  return (
    <div>
      <h3 className={SECTION_LABEL}>I bring</h3>
      <ul className="space-y-1 text-base text-neutral-700 dark:text-neutral-300">
        {BRING.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
        I need a power outlet near the stage and a staff member in the room.
      </p>
    </div>
  );
}
