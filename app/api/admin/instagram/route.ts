import { NextResponse } from "next/server";
import { connectInstagram, disconnectInstagram, instagramAccount } from "../../../lib/instagram";
import { within } from "../../../lib/livestream";
import { instagramLiveAccount, removeInstagramLiveToken, saveInstagramLiveToken } from "../../../lib/instagram-live";
import { roleForToken } from "../../shared/admin-auth";
import { adminJson } from "../../shared/admin-route";

// adminJson lets the agent role through, so check for the owner first.
async function ownerJson(request: Request, handler: () => Promise<unknown>) {
  const match = (request.headers.get("cookie") || "").match(/(?:^|;\s*)admin-auth=([^;]+)/);
  if ((await roleForToken(match ? decodeURIComponent(match[1]) : undefined)) !== "owner") {
    return NextResponse.json({ error: "Owner only" }, { status: 403 });
  }
  return adminJson(request, handler);
}

export function GET(request: Request) {
  return ownerJson(request, async () => {
    // Fails rather than leave the page saying "Checking..." for good.
    const [account, live] = await within(Promise.all([instagramAccount(), instagramLiveAccount()]), Date.now() + 6000);
    // Never the tokens.
    return {
      account: account && { username: account.username, expiresAt: account.expires_at },
      live: live && { username: live.username, commentsOnBackup: live.commentsOnBackup },
    };
  });
}

export function POST(request: Request) {
  return ownerJson(request, async () => {
    const body = await request.json();
    const token = String(body.token ?? "").trim();
    if (!token) throw new Error("Access token is required");
    return body.use === "live" ? saveInstagramLiveToken(token) : connectInstagram(token);
  });
}

export function DELETE(request: Request) {
  return ownerJson(request, async () => {
    const live = new URL(request.url).searchParams.get("use") === "live";
    await (live ? removeInstagramLiveToken() : disconnectInstagram());
    return { ok: true };
  });
}
