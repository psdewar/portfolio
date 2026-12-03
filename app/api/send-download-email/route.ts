import { NextRequest, NextResponse } from "next/server";
import { getPurchaseBySessionId, markEmailSent, updatePurchaseEmail, isKeepalive } from "../../../lib/supabase-admin";
import { sendDownloadEmail } from "../../../lib/sendgrid";
import { downloadTitle, downloadSlug } from "../shared/products";

export async function POST(request: NextRequest) {
  try {
    const { sessionId, email } = await request.json();

    if (!sessionId) {
      return NextResponse.json({ error: "Missing session_id" }, { status: 400 });
    }

    // Ignore keepalive pings
    if (isKeepalive(sessionId)) {
      return NextResponse.json({ error: "Invalid session" }, { status: 400 });
    }

    // Get purchase from Supabase
    const purchase = await getPurchaseBySessionId(sessionId);

    if (!purchase) {
      return NextResponse.json({ error: "Purchase not found" }, { status: 404 });
    }

    // Ignore keepalive rows
    if (isKeepalive(purchase.product_id) || isKeepalive(purchase.email)) {
      return NextResponse.json({ error: "Invalid purchase" }, { status: 400 });
    }

    if (purchase.payment_status !== "paid") {
      return NextResponse.json({ error: "Payment not completed" }, { status: 400 });
    }

    let recipientEmail = purchase.email;
    if (!recipientEmail && email) {
      await updatePurchaseEmail(sessionId, email);
      recipientEmail = email;
    } else if (email && recipientEmail && email.toLowerCase() !== recipientEmail.toLowerCase()) {
      return NextResponse.json({ error: "Email does not match this order" }, { status: 403 });
    }

    if (!recipientEmail) {
      return NextResponse.json({ error: "No email address" }, { status: 400 });
    }

    // Check if already sent
    if (purchase.email_sent) {
      return NextResponse.json({
        success: true,
        message: "Email already sent. Check your inbox (and spam folder).",
      });
    }

    // Build download URL
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://peytspencer.com";
    const downloadUrl = `${baseUrl}/download?session_id=${sessionId}`;

    // Send email
    const sent = await sendDownloadEmail({
      to: recipientEmail,
      productName: purchase.product_name || "Your music",
      title: downloadTitle(purchase.downloadable_assets, purchase.product_name || "Your music"),
      trackSlug: downloadSlug(purchase.downloadable_assets),
      downloadUrl,
    });

    if (!sent) {
      return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
    }

    // Mark as sent
    await markEmailSent(sessionId);

    return NextResponse.json({
      success: true,
      message: `Download link sent to ${recipientEmail}`,
    });
  } catch (error) {
    console.error("Send download email error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
