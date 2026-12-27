import { useRef, useState } from "react";

/** Shows a change at once, saves in order, and rolls back if the newest save fails. */
export function useSaved<T>(
  server: T,
  save: (value: T) => Promise<unknown>,
  reload: () => Promise<void>,
) {
  const [pending, setPending] = useState<{ value: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const queue = useRef(Promise.resolve());

  const set = (value: T) => {
    const id = ++latest.current;
    setPending({ value });
    setError(null);
    queue.current = queue.current.then(async () => {
      try {
        await save(value);
      } catch (e) {
        if (id !== latest.current) return;
        setPending(null);
        setError(`Not saved: ${e instanceof Error ? e.message : "unknown error"}`);
        await reload().catch(() => undefined);
        return;
      }
      // If the reload fails, keep showing what was saved.
      await reload().then(
        () => {
          if (id === latest.current) setPending(null);
        },
        () => undefined,
      );
    });
  };

  return [pending ? pending.value : server, set, error] as const;
}
