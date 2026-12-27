import { NextRequest, NextResponse } from "next/server";
import { connectTwitch, TWITCH_OAUTH_COOKIE, twitchRedirectUri } from "../../../../lib/twitch";

async function connect(request: NextRequest, redirectUri: string) {
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  if (error) throw new Error(`Twitch: ${error}`);
  const state = params.get("state");
  if (!state || state !== request.cookies.get(TWITCH_OAUTH_COOKIE)?.value) {
    throw new Error("Invalid OAuth state");
  }
  const code = params.get("code");
  if (!code) throw new Error("Missing authorization code");
  await connectTwitch(code, redirectUri);
}

export async function GET(request: NextRequest) {
  const redirectUri = twitchRedirectUri(request);
  const back = new URL("/admin/livestream", redirectUri);
  try {
    await connect(request, redirectUri);
    back.searchParams.set("connected", "twitch");
  } catch (error) {
    console.error("[twitch] connect failed:", error);
    back.searchParams.set("twitch_error", error instanceof Error ? error.message : String(error));
  }
  const response = NextResponse.redirect(back);
  response.cookies.set(TWITCH_OAUTH_COOKIE, "", { path: "/api/admin/twitch", maxAge: 0 });
  return response;
}
