"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type Store = {
  values: Record<string, unknown>;
  set: (key: string, update: unknown) => void;
  locked: { current: boolean };
};

const StoreContext = createContext<Store | null>(null);

// In-memory only (no storage): every form instance below binds to the same values.
export function FormStoreProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const locked = useRef(false);
  const set = useCallback((key: string, update: unknown) => {
    setValues((prev) => ({
      ...prev,
      [key]: typeof update === "function" ? (update as (p: unknown) => unknown)(prev[key]) : update,
    }));
  }, []);
  return <StoreContext.Provider value={{ values, set, locked }}>{children}</StoreContext.Provider>;
}

function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("FormStoreProvider missing");
  return store;
}

// Drop-in for useState, shared by every form instance under the provider.
export function useShared<T>(key: string, initial: T) {
  const store = useStore();
  const value = (key in store.values ? store.values[key] : initial) as T;
  const setValue = useCallback(
    (update: T | ((prev: T) => T)) =>
      store.set(key, typeof update === "function" ? (prev: unknown) => (update as (p: T) => T)((prev === undefined ? initial : prev) as T) : update),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.set, key],
  );
  return [value, setValue] as const;
}

// One submission at a time across all instances.
export function useSubmitLock() {
  return useStore().locked;
}
