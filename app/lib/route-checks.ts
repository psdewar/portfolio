export const isFundPath = (pathname: string) => pathname === "/fund" || pathname.startsWith("/fund/");
export const isLivePath = (pathname: string) => pathname === "/live" || pathname.startsWith("/live/");
// /live draws its own menu on desktop, so the top bar is hidden there.
export const hidesDesktopHeader = (pathname: string) => isLivePath(pathname);

// The top bar's inner column and surface, matched per page so the name lines up with the page's content edge.
const NAV_COLUMN_DEFAULT = "max-w-7xl px-4 sm:px-6 lg:px-8";
export const navColumnClass = (pathname: string) => {
  if (pathname === "/book") return "max-w-6xl px-5 sm:px-10";
  if (pathname === "/rsvp") return "max-w-none px-4 sm:px-6 lg:pl-12 lg:pr-[max(2rem,calc((100vw-80rem)/2+2rem))]";
  return NAV_COLUMN_DEFAULT;
};
export const navSurfaceClass = (pathname: string) => {
  if (pathname === "/rsvp") return "rsvp-root";
  if (pathname === "/support") return "bg-neutral-50 dark:bg-gray-900";
  if (pathname === "/listen") return "bg-neutral-900 text-white";
  return "bg-white dark:bg-gray-900";
};
