import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { TWITCH_OAUTH_COOKIE, twitchAuthUrl, twitchRedirectUri } from "../../../../lib/twitch";

export function GET(request: NextRequest) {
  const state = randomUUID();
  const redirectUri = twitchRedirectUri(request);
  let authUrl: string;
  try {
    authUrl = twitchAuthUrl(state, redirectUri);
  } catch (error) {
    console.error("[twitch] connect failed:", error);
    const back = new URL("/admin/livestream", redirectUri);
    back.searchParams.set("twitch_error", error instanceof Error ? error.message : String(error));
    return NextResponse.redirect(back);
  }
  const response = NextResponse.redirect(authUrl);
  response.cookies.set(TWITCH_OAUTH_COOKIE, state, {
    httpOnly: true,
    secure: redirectUri.startsWith("https"),
    sameSite: "lax",
    path: "/api/admin/twitch",
    maxAge: 600,
  });
  return response;
}
