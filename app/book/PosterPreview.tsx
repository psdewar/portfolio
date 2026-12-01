"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type Preview = {
  organization: string;
  setOrganization: (v: string) => void;
  location: string;
  setLocation: (v: string) => void;
};

const PreviewContext = createContext<Preview | null>(null);

// Carries the two fields the poster previews from the form to the poster on the other side of the page.
export function PosterPreviewProvider({ children }: { children: ReactNode }) {
  const [organization, setOrganization] = useState("");
  const [location, setLocation] = useState("");
  return (
    <PreviewContext.Provider value={{ organization, setOrganization, location, setLocation }}>
      {children}
    </PreviewContext.Provider>
  );
}

export function usePreview() {
  const ctx = useContext(PreviewContext);
  if (!ctx) throw new Error("PosterPreviewProvider missing");
  return ctx;
}
