import { NextRequest, NextResponse } from "next/server";
import type { ChatMessage } from "../../../lib/live-chat";
import { deliverComment, logRelayError } from "../../../lib/livestream";
import { isRelayAuthorized } from "../../../lib/relay-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const MAX_BODY = 16 * 1024;
const MAX_NAME = 100;
// Above the chat's own limit, so the chat server makes the cut and marks it.
const MAX_TEXT = 500;
const ID = /^[\w.:=-]{1,200}$/;

// By code point, so an emoji is never cut in half.
const clip = (text: string, length: number) => Array.from(text).slice(0, length).join("");

function parseComment(raw: string): ChatMessage | null {
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const { id, ts, author, name, text } = body ?? {};
  if (typeof id !== "string" || !ID.test(id) || typeof author !== "string" || !ID.test(author)) return null;
  // Milliseconds: a value in seconds would read as 1970 and be dropped without a word.
  if (!Number.isSafeInteger(ts) || ts < 1e12 || ts > Date.now() + 5 * 60_000) return null;
  if (typeof name !== "string" || typeof text !== "string" || !text.trim()) return null;
  return {
    id,
    ts,
    author,
    name: clip(name.trim(), MAX_NAME) || "Instagram viewer",
    text: clip(text.trim(), MAX_TEXT),
  };
}

/** Live comments forwarded by the service that receives Instagram's webhook. */
export async function POST(request: NextRequest) {
  if (!isRelayAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const comment = parseComment(raw);
  if (!comment) return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  try {
    // Public stream first; a practice comment only ever reaches the rehearsal chat.
    return NextResponse.json({ path: await deliverComment("instagram", comment, ["live", "rehearsal"]) });
  } catch (e) {
    logRelayError("instagram chat", e);
    return NextResponse.json({ error: "Chat delivery failed" }, { status: 502 });
  }
}
