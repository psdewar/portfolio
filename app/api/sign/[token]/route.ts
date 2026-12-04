import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import { sendSignedLetter } from "../../../../lib/sendgrid";
import { takePdf } from "../../../lib/screenshot";
import { accessForRequest, getLetter, renderLetterHtml, SIGN_BUCKET } from "../../../lib/sign";
import {
  isShortText,
  isStringArray,
  SIGN_LIMITS,
  type LetterDefinition,
  type LetterSubmission,
} from "../../../lib/sign-shared";

export const maxDuration = 60;

const PNG_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

function parseDefinition(b: Record<string, unknown>): Omit<LetterDefinition, "fields"> | null {
  if (
    !isStringArray(b.addressee, SIGN_LIMITS.lines) ||
    !isStringArray(b.paragraphs, SIGN_LIMITS.paragraphs) ||
    !isShortText(b.salutation) ||
    !isShortText(b.closing) ||
    !isShortText(b.signerName)
  ) {
    return null;
  }
  return {
    addressee: b.addressee,
    paragraphs: b.paragraphs,
    salutation: b.salutation,
    closing: b.closing,
    signerName: b.signerName,
  };
}

export async function PUT(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if ((await accessForRequest(token, req)) !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const letter = await getLetter(token);
  if (!letter) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (letter.signed_at) return NextResponse.json({ error: "signed" }, { status: 409 });

  const body = await req.json().catch(() => null);
  const def = body && parseDefinition(body);
  if (!def || !def.paragraphs.length) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("sign_letters")
    .update({
      definition: { ...letter.definition, ...def, fields: letter.definition.fields },
      signer_name: def.signerName,
      updated_at: new Date().toISOString(),
    })
    .eq("token", token)
    .is("signed_at", null)
    .select("token");
  if (error) return NextResponse.json({ error: "Save failed" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "signed" }, { status: 409 });
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const letter = await getLetter(token);
  if (!letter) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await accessForRequest(token, req))) return NextResponse.json({ error: "Locked" }, { status: 401 });
  if (letter.signed_at) return NextResponse.json({ error: "signed" }, { status: 409 });

  const raw = await req.text();
  if (raw.length > SIGN_LIMITS.signatureBytes + 200_000) {
    return NextResponse.json({ error: "Too large" }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }
  const def = parseDefinition(body);
  const fv = body.fieldValues as Record<string, unknown> | undefined;
  const signature = body.signature;
  if (
    !def ||
    !isShortText(body.date) ||
    !fv ||
    typeof signature !== "string" ||
    signature.length > SIGN_LIMITS.signatureBytes ||
    !PNG_URL.test(signature)
  ) {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }
  const fieldValues: Record<string, string> = {};
  for (const f of letter.definition.fields) {
    const v = fv[f.key];
    if (!isShortText(v) || !v.trim()) return NextResponse.json({ error: "Invalid" }, { status: 400 });
    fieldValues[f.key] = v.trim();
  }
  const sub: LetterSubmission = { ...def, date: body.date, fieldValues, signature };
  const joined = [sub.date, sub.salutation, sub.closing, sub.signerName, ...sub.addressee, ...sub.paragraphs, ...Object.values(fieldValues)];
  if (
    joined.some((t) => t.includes("[")) ||
    !sub.paragraphs.length ||
    [sub.date, sub.salutation, sub.closing, sub.signerName, ...sub.paragraphs].some((t) => !t.trim())
  ) {
    return NextResponse.json({ error: "Invalid" }, { status: 400 });
  }

  const signedAt = new Date().toISOString();
  const { data: claimed } = await supabaseAdmin
    .from("sign_letters")
    .update({ signed_at: signedAt })
    .eq("token", token)
    .is("signed_at", null)
    .select("token");
  if (!claimed?.length) return NextResponse.json({ error: "signed" }, { status: 409 });

  const release = () =>
    supabaseAdmin.from("sign_letters").update({ signed_at: null, pdf_path: null }).eq("token", token);

  try {
    const pdf = Buffer.from(
      await takePdf({
        htmlContent: renderLetterHtml(letter.definition, sub),
        viewport: { width: 816, height: 1056 },
        pageFormat: "Letter",
        margin: "1in",
      }),
    );
    const pdfPath = `${token}.pdf`;
    const { error } = await supabaseAdmin.storage
      .from(SIGN_BUCKET)
      .upload(pdfPath, pdf, { contentType: "application/pdf", upsert: true });
    if (error) throw error;
    await supabaseAdmin
      .from("sign_letters")
      .update({ pdf_path: pdfPath, signer_name: sub.signerName })
      .eq("token", token);

    const emailed = await sendSignedLetter({
      title: letter.title,
      signerName: sub.signerName,
      pdf,
      fileName: `${letter.slug}-signed.pdf`,
    });
    return NextResponse.json({ ok: true, emailed });
  } catch (e) {
    console.error("[sign] failed", e);
    await release();
    return NextResponse.json({ error: "Could not sign. Try again." }, { status: 500 });
  }
}
