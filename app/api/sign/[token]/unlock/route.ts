import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../../lib/supabase-admin";
import { getLetter, isValidToken, makeSignCookie, verifyPasscode, MAX_MISSES, LOCK_MINUTES } from "../../../../lib/sign";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isValidToken(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await supabaseAdmin.rpc("sign_try_unlock", {
    p_token: token,
    p_max: MAX_MISSES,
    p_lock_minutes: LOCK_MINUTES,
  });
  const attempt = Array.isArray(data) ? data[0] : data;
  if (error || !attempt) return NextResponse.json({ error: "Try again" }, { status: 500 });
  if (attempt.status === "missing") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (attempt.status === "dead") return NextResponse.json({ error: "locked", hard: true }, { status: 423 });
  if (attempt.status === "locked") {
    return NextResponse.json(
      { error: "locked", minutes: Math.ceil(attempt.retry_seconds / 60) },
      { status: 429, headers: { "Retry-After": String(attempt.retry_seconds) } },
    );
  }

  const letter = await getLetter(token);
  if (!letter) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const passcode = typeof body?.passcode === "string" ? body.passcode.trim().slice(0, 64) : "";

  if (!passcode || !verifyPasscode(passcode, letter.pass_hash)) {
    if (attempt.attempts === 0) {
      return NextResponse.json({ error: "locked", minutes: LOCK_MINUTES }, { status: 429 });
    }
    return NextResponse.json({ error: "wrong", left: MAX_MISSES - attempt.attempts }, { status: 401 });
  }

  await supabaseAdmin
    .from("sign_letters")
    .update({
      failed_attempts: 0,
      locked_until: null,
      total_failed: Math.max(letter.total_failed - 1, 0),
    })
    .eq("token", token);
  const c = makeSignCookie(token);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(c.name, c.value, c.options);
  return res;
}
