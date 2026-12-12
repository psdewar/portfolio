"use client";

import { createContext, useContext, useLayoutEffect } from "react";

export const UpcomingShowsContext = createContext(true);

export const InlineNavContext = createContext({ active: false, claim: (_: boolean) => {} });

export function useClaimInlineNav() {
  const { claim } = useContext(InlineNavContext);
  useLayoutEffect(() => {
    claim(true);
    return () => claim(false);
  }, [claim]);
}
