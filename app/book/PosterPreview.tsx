"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { LocationFields } from "../lib/location";

type Preview = {
  organization: string;
  setOrganization: (v: string) => void;
  location: LocationFields;
  setLocation: (v: LocationFields) => void;
  date: string;
  setDate: (v: string) => void;
  doorTime: string;
  setDoorTime: (v: string) => void;
};

const PreviewContext = createContext<Preview | null>(null);

// Carries what the form fills in (organization, place, date, doors) to the poster on the other side of the page.
export function PosterPreviewProvider({ children }: { children: ReactNode }) {
  const [organization, setOrganization] = useState("");
  const [location, setLocation] = useState<LocationFields>({});
  const [date, setDate] = useState("");
  const [doorTime, setDoorTime] = useState("");
  return (
    <PreviewContext.Provider
      value={{ organization, setOrganization, location, setLocation, date, setDate, doorTime, setDoorTime }}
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
