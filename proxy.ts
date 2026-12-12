import { NextRequest, NextResponse } from "next/server";
import { roleForToken } from "./app/api/shared/admin-auth";
import { canAccess } from "./app/lib/admin-roles";
import { rsvpProxyTarget } from "./app/rsvp/expired-redirect";

const OWNER_DELETE_PATHS = ["/api/legs", "/api/shows", "/api/sponsors", "/api/rsvp"];

const TEE_COLOR_PATHS: Record<string, string> = { "/sHop": "maroon", "/Shop": "forest" };

export async function proxy(request: NextRequest) {
  const response = NextResponse.next();

  // Security headers for all requests
  response.headers.set("X-DNS-Prefetch-Control", "off");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "geolocation=(), microphone=(), camera=()");

  // Admin gate (printouts stay public). Cookie is set by /api/admin-login.
  const { pathname } = request.nextUrl;
  const teeColor = TEE_COLOR_PATHS[pathname];
  if (teeColor) {
    const url = request.nextUrl.clone();
    url.pathname = "/shop";
    url.searchParams.set("color", teeColor);
    return NextResponse.redirect(url, 307);
  }

  const rsvpMatch = /^\/rsvp(?:\/([^/]+))?\/?$/.exec(pathname);
  if (rsvpMatch && (request.method === "GET" || request.method === "HEAD")) {
    const slug = rsvpMatch[1] ? decodeURIComponent(rsvpMatch[1]) : null;
    const target = await rsvpProxyTarget(slug, request.nextUrl.searchParams);
    if (target) return NextResponse.redirect(new URL(target, request.url), 307);
  }

  const needsAdmin =
    (pathname.startsWith("/admin") && !pathname.startsWith("/admin/printouts")) ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/ledger") ||
    pathname.startsWith("/api/catalog");
  const isApi = pathname.startsWith("/api/");
  const ownerOnly =
    request.method !== "GET" &&
    (pathname.startsWith("/api/legs") ||
      (request.method === "DELETE" && OWNER_DELETE_PATHS.some((p) => pathname.startsWith(p))));
  if (needsAdmin || ownerOnly) {
    const role = await roleForToken(request.cookies.get("admin-auth")?.value);
    if (!role && isApi) {
      return new NextResponse(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }
    if (role && !canAccess(role, pathname, request.method)) {
      return isApi
        ? new NextResponse(JSON.stringify({ error: "Forbidden" }), {
            status: 403,
            headers: { "content-type": "application/json" },
          })
        : new NextResponse("Forbidden", { status: 403 });
    }
  }

  // Additional security for API routes
  if (request.nextUrl.pathname.startsWith("/api/")) {
    // Add API-specific security headers
    response.headers.set("X-Robots-Tag", "noindex, nofollow");

    // Rate limiting headers (for monitoring)
    const ip =
      request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown";
    response.headers.set("X-Client-IP", ip.split(",")[0]);

    // Validate content type for POST requests
    if (request.method === "POST") {
      const contentType = request.headers.get("content-type");
      if (!contentType?.includes("application/json")) {
        return new NextResponse("Invalid content type", { status: 400 });
      }
    }
  }

  // Protect sensitive API endpoints
  if (
    request.nextUrl.pathname.startsWith("/api/create-checkout-session") ||
    request.nextUrl.pathname.startsWith("/api/fund-project")
  ) {
    // Verify user agent for checkout endpoints only (not downloads)
    const userAgent = request.headers.get("user-agent");
    if (!userAgent || userAgent.length < 10) {
      return new NextResponse("Invalid request", { status: 403 });
    }

    const suspiciousPatterns = [/bot/i, /crawler/i, /spider/i, /scraper/i];

    if (suspiciousPatterns.some((pattern) => pattern.test(userAgent))) {
      if (process.env.NODE_ENV === "development") {
        const clientIp = request.headers.get("x-forwarded-for") || "unknown";
        console.warn(`Suspicious user agent blocked: ${userAgent}, IP: ${clientIp}`);
      }
      return new NextResponse("Access denied", { status: 403 });
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public (public files)
     */
    "/((?!_next/static|_next/image|favicon.ico|public).*)",
  ],
};
