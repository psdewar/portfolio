export const isSignPath = (pathname: string) => pathname.startsWith("/sign/");
export const isVersePath = (pathname: string) => pathname.startsWith("/verse/");
export const isLivePath = (pathname: string) => pathname === "/live" || pathname.startsWith("/live/");

const STANDALONE_PREFIXES = ["/book", "/fund", "/sign", "/checkin", "/ticket", "/download", "/hire", "/ftgu", "/mula-freestyle", "/shop/success"];
const STANDALONE_EXACT = ["/moments"];

export const isStandalonePath = (pathname: string) =>
  STANDALONE_EXACT.includes(pathname) ||
  STANDALONE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
