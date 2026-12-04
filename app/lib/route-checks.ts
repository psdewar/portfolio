export const isFundPath = (pathname: string) => pathname === "/fund" || pathname.startsWith("/fund/");
export const isSignPath = (pathname: string) => pathname.startsWith("/sign/");
export const isLivePath = (pathname: string) => pathname === "/live" || pathname.startsWith("/live/");
const SITE_RAIL_PATHS = new Set(["/listen", "/support", "/shop", "/rsvp"]);
export const hasSiteRail = (pathname: string) => SITE_RAIL_PATHS.has(pathname);
export const hidesDesktopHeader = (pathname: string) => isLivePath(pathname) || hasSiteRail(pathname);
