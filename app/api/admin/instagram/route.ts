import { NextResponse } from "next/server";
import { connectInstagram, disconnectInstagram, instagramAccount } from "../../../lib/instagram";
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
    const account = await instagramAccount();
    return {
      account: account && { username: account.username, expiresAt: account.expires_at },
    };
  });
}

export function POST(request: Request) {
  return ownerJson(request, async () => {
    const token = String((await request.json()).token ?? "").trim();
    if (!token) throw new Error("Access token is required");
    return connectInstagram(token);
  });
}

export function DELETE(request: Request) {
  return ownerJson(request, async () => {
    await disconnectInstagram();
    return { ok: true };
  });
}
