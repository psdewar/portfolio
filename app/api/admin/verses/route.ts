import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { isAdminAuthorized } from "../../shared/admin-auth";
import { getVerseSong } from "../../../lib/verse";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function POST(request: Request) {
  if (!(await isAdminAuthorized(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const name = text(body.name);
  const song = text(body.song);
  const line = text(body.line);
  if (!name || !line || !getVerseSong(song)) {
    return NextResponse.json({ error: "Name, song and line are required." }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("verse_invites")
    .insert({ token: randomBytes(24).toString("base64url"), name, song, line })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ invite: data });
}

export async function PATCH(request: Request) {
  if (!(await isAdminAuthorized(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const reset = body.resetDownloads === true;
  if (typeof body.token !== "string" || (!reset && typeof body.active !== "boolean")) {
    return NextResponse.json({ error: "Token and active are required." }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("verse_invites")
    .update(reset ? { downloads: 0 } : { active: body.active })
    .eq("token", body.token)
    .select("*")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ invite: data });
}
