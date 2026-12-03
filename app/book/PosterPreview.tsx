"use client";

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { LocationFields } from "../lib/location";

type Preview = {
  location: LocationFields;
  setLocation: (v: LocationFields) => void;
  date: string;
  setDate: (v: string) => void;
  doorTime: string;
  setDoorTime: (v: string) => void;
  otherDates: { date: string; doors: string }[];
  setOtherDates: Dispatch<SetStateAction<{ date: string; doors: string }[]>>;
};

const PreviewContext = createContext<Preview | null>(null);

// Carries what the form fills in (place, date, doors) to the poster on the other side of the page.
export function PosterPreviewProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LocationFields>({});
  const [date, setDate] = useState("");
  const [doorTime, setDoorTime] = useState("");
  const [otherDates, setOtherDates] = useState<{ date: string; doors: string }[]>([]);
  return (
    <PreviewContext.Provider
      value={{ location, setLocation, date, setDate, doorTime, setDoorTime, otherDates, setOtherDates }}
    >
      {children}
    </PreviewContext.Provider>
  );
}

export function usePreview() {
  const ctx = useContext(PreviewContext);
  if (!ctx) throw new Error("PosterPreviewProvider missing");
  return ctx;
}
