import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../../lib/supabase-admin";
import { accessForRequest, getLetter, SIGN_BUCKET } from "../../../../lib/sign";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const letter = await getLetter(token);
  if (!letter?.pdf_path || !letter.signed_at) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await accessForRequest(token, req))) return NextResponse.json({ error: "Locked" }, { status: 401 });

  const { data, error } = await supabaseAdmin.storage.from(SIGN_BUCKET).download(letter.pdf_path);
  if (error || !data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(await data.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${letter.slug}-signed.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
