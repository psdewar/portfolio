import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import Stripe from "stripe";
import { stripe } from "../../shared/stripe-utils";
import {
  getProduct,
  requiresShipping,
  hasDigitalAssets,
  getDownloadableAssets,
  downloadTitle,
  downloadSlug,
  isTestMode,
} from "../../shared/products";
import { savePurchase, getPurchaseBySessionId, isKeepalive, decrementInventory, markEmailSent, type Purchase } from "../../../../lib/supabase-admin";
import { sendDownloadEmail, sendSupporterWelcomeEmail } from "../../../../lib/sendgrid";
import { supporterClaimPath } from "../../../lib/confirm";
import PostHogClient from "../../../../lib/posthog";
import { isSupporterSession, tierFromSession } from "../../shared/supporter-lookup";

const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(request: NextRequest) {
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature");

  let event: Stripe.Event;

  try {
    if (!endpointSecret) {
      console.error("Stripe webhook secret not found");
      return NextResponse.json({ error: "Webhook secret not configured" }, { status: 500 });
    }

    event = stripe.webhooks.constructEvent(payload, sig!, endpointSecret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(`Webhook signature verification failed: ${message}`);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const testMode = isTestMode();
  if (testMode) {
    console.log(`[Webhook] TEST MODE - Event: ${event.type}`);
  }

  switch (event.type) {
    case "checkout.session.completed":
      if (!(await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session))) {
        return NextResponse.json({ error: "Failed to save purchase" }, { status: 500 });
      }
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
      await handleSubscriptionChange(event.data.object as Stripe.Subscription);
      break;
    case "customer.subscription.deleted":
      await handleSubscriptionCancelled(event.data.object as Stripe.Subscription);
      break;
    case "payment_intent.succeeded":
      if (!(await handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent))) {
        return NextResponse.json({ error: "Failed to save purchase" }, { status: 500 });
      }
      break;
    case "charge.refunded":
      await handleRefund(event.data.object as Stripe.Charge);
      break;
  }

  return NextResponse.json({ received: true });
}

async function handlePaymentIntentSucceeded(paymentIntent: Stripe.PaymentIntent): Promise<boolean> {
  const metadata = paymentIntent.metadata;
  if (!metadata) return true;

  // Only process in-person payments — online payments are handled by checkout.session.completed
  if (metadata.channel !== "in-person") return true;

  // Support comma-separated productIds (new) or single productId (legacy)
  const productIdsRaw = metadata.productIds || metadata.productId;
  if (!productIdsRaw) return true;

  const productIds = productIdsRaw.split(",").filter(Boolean);
  const allAssets: string[] = [];
  const productNames: string[] = [];

  for (const pid of productIds) {
    const product = getProduct(pid);
    if (product && hasDigitalAssets(pid)) {
      allAssets.push(...getDownloadableAssets(product));
      productNames.push(product.name);
    }
  }

  if (allAssets.length === 0) return true;

  const combinedName = productNames.join(" + ");
  const combinedProductId = productIds.join(",");
  const email = metadata.email;

  const purchase = await savePurchase({
    sessionId: paymentIntent.id,
    email: email || "",
    productId: combinedProductId,
    productName: combinedName,
    downloadableAssets: allAssets,
    amountCents: paymentIntent.amount,
    paymentStatus: "paid",
  });
  if (!purchase) return false;

  if (email) {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://peytspencer.com";
    const downloadUrl = `${baseUrl}/download?session_id=${paymentIntent.id}`;

    const emailSent = await sendDownloadEmail({
      to: email,
      productName: combinedName,
      title: downloadTitle(allAssets, combinedName),
      trackSlug: downloadSlug(allAssets),
      downloadUrl,
    });

    if (emailSent) {
      await markEmailSent(paymentIntent.id);
      console.log(`[Webhook] Download email sent to ${email} for ${combinedName} (in-person)`);
    }
  }
  return true;
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<boolean> {
  const metadata = session.metadata;
  if (!metadata) return true;

  const productId = metadata.productId;
  const productType = metadata.productType;

  // Ignore keepalive pings
  if (isKeepalive(productId) || isKeepalive(session.id)) {
    return true;
  }

  const product = productId ? getProduct(productId) : null;
  const digital = !!product && hasDigitalAssets(productId!);
  const prior = digital ? await getPurchaseBySessionId(session.id) : null;

  if (digital && !(await handleDigitalFulfillment(session, product, prior))) return false;

  if (!prior) {
    await trackCheckoutCompleted(session);

    const supporterEmail = session.customer_details?.email || session.customer_email;
    if (isSupporterSession(session) && supporterEmail) {
      await sendSupporterWelcomeEmail({ to: supporterEmail, claimPath: supporterClaimPath(supporterEmail) });
    }
  }

  if (metadata.type === "project_funding" || productType === "funding") {
    await updateProjectFunding(session);
    return true;
  }

  if (product) {
    if (requiresShipping(product) && !prior) {
      await handlePhysicalOrder(session, product);
    }
  } else {
    if (metadata.trackId) {
      await handleLegacyTrackPurchase(session);
    }
  }

  if (productId === "support-next-concert") {
    await trackRsvpSupportPaid(session);
  }
  return true;
}

function checkoutProduct(session: Stripe.Checkout.Session) {
  if (isSupporterSession(session)) return "monthly";
  if (session.metadata?.productId === "tee-patience") return "tee";
  if (session.metadata?.type === "contribution") return "fund";
  return null;
}

async function trackCheckoutCompleted(session: Stripe.Checkout.Session) {
  const product = checkoutProduct(session);
  if (!product) return;
  try {
    const metadata = session.metadata || {};
    const posthog = PostHogClient();
    posthog.capture({
      distinctId: session.customer_details?.email || session.customer_email || session.id,
      event: "checkout_completed",
      properties: {
        $insert_id: `${session.id}-checkout_completed`,
        product,
        amount: (session.amount_total || 0) / 100,
        checkin_id: metadata.checkinId,
        ...(product === "monthly" && {
          source: metadata.checkinId ? "checkin" : "support",
          tier: tierFromSession(session),
          billing_period: metadata.projectId === "annual-support" ? "annually" : "monthly",
        }),
        ...(product === "tee" && { color: metadata.color, size: metadata.size }),
      },
    });
    await posthog.shutdown();
  } catch (error) {
    console.error("Error tracking checkout completion:", error);
  }
}

async function trackRsvpSupportPaid(session: Stripe.Checkout.Session) {
  try {
    const metadata = session.metadata || {};
    const posthog = PostHogClient();
    posthog.capture({
      distinctId: metadata.phDistinctId || session.customer_details?.email || session.id,
      event: "rsvp_support_paid",
      properties: {
        amount: (session.amount_total || 0) / 100,
        event_id: metadata.eventId,
      },
    });
    await posthog.shutdown();
  } catch (error) {
    console.error("Error tracking rsvp support payment:", error);
  }
}

async function handlePhysicalOrder(
  session: Stripe.Checkout.Session,
  product: ReturnType<typeof getProduct>
) {
  if (!product) return;

  const metadata = session.metadata;

  // Decrement inventory in Supabase
  if (metadata?.size && metadata?.color) {
    const sku = `${metadata.color.toLowerCase()}-${metadata.size.toLowerCase()}`;
    await decrementInventory(sku);
  }
}

async function handleDigitalFulfillment(
  session: Stripe.Checkout.Session,
  product: ReturnType<typeof getProduct>,
  prior: Purchase | null
): Promise<boolean> {
  if (!product) return true;

  const assets = getDownloadableAssets(product);
  const email = session.customer_details?.email;
  const testMode = isTestMode();

  if (testMode) {
    console.log("[Webhook] TEST MODE - Digital fulfillment:", {
      sessionId: session.id,
      email,
      productId: product.id,
      assets,
    });
  }

  if (email) {
    // Save purchase to database
    const purchase = await savePurchase({
      sessionId: session.id,
      email,
      productId: product.id,
      productName: product.name,
      downloadableAssets: assets,
      amountCents: session.amount_total || undefined,
      paymentStatus: "paid",
    });
    if (!purchase) return false;

    if (prior?.email_sent) return true;

    // Send download email automatically
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://peytspencer.com";
    const downloadUrl = `${baseUrl}/download?session_id=${session.id}`;

    if (testMode) {
      console.log("[Webhook] TEST MODE - Would send email:", {
        to: email,
        productName: product.name,
        downloadUrl,
      });
    }

    const emailSent = await sendDownloadEmail({
      to: email,
      productName: product.name,
      title: downloadTitle(assets, product.name),
      trackSlug: downloadSlug(assets),
      downloadUrl,
    });

    if (emailSent) {
      await markEmailSent(session.id);
      console.log(`[Webhook] Download email sent to ${email} for ${product.name}`);
    } else {
      console.error(`[Webhook] Failed to send download email to ${email}`);
    }
  }
  return true;
}

async function handleLegacyTrackPurchase(session: Stripe.Checkout.Session) {
  // Legacy single track purchase - no action needed
}

async function updateProjectFunding(session: Stripe.Checkout.Session) {
  try {
    const metadata = session.metadata;
    if (!metadata?.projectId) return;

    const { projectId } = metadata;

    // Track live stream tips in PostHog
    if (projectId === "live-stream") {
      const posthog = PostHogClient();
      const distinctId = session.customer_details?.email || session.id;
      const amountCents = session.amount_total || 0;
      posthog.capture({
        distinctId,
        event: "tip_completed",
        properties: {
          amount: amountCents / 100,
          source: "live-stream",
        },
      });
      await posthog.shutdown();
      return; // Live stream tips don't need project funding update
    }

    // Trigger ISR rebuild so page shows updated stats
    revalidatePath(`/fund/${projectId}`);
  } catch (error) {
    console.error("Error updating project funding:", error);
  }
}

async function handleSubscriptionChange(subscription: Stripe.Subscription) {
  try {
    const customerId = typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;
    const status = subscription.status;

    // Log subscription changes for now
    // Future: Update supporter status in database
    console.log(`Subscription ${subscription.id} for customer ${customerId}: ${status}`);

    // Track in PostHog
    const posthog = PostHogClient();
    posthog.capture({
      distinctId: customerId,
      event: "subscription_updated",
      properties: {
        subscription_id: subscription.id,
        status,
        plan_amount: subscription.items.data[0]?.price?.unit_amount,
        plan_interval: subscription.items.data[0]?.price?.recurring?.interval,
      },
    });
    await posthog.shutdown();
  } catch (error) {
    console.error("Error handling subscription change:", error);
  }
}

async function handleSubscriptionCancelled(subscription: Stripe.Subscription) {
  try {
    const customerId = typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

    console.log(`Subscription ${subscription.id} cancelled for customer ${customerId}`);

    // Track in PostHog
    const posthog = PostHogClient();
    posthog.capture({
      distinctId: customerId,
      event: "subscription_cancelled",
      properties: {
        subscription_id: subscription.id,
        canceled_at: subscription.canceled_at,
      },
    });
    await posthog.shutdown();

    // Future: Revoke supporter status in database
    // For now, supporter cookie will eventually expire
  } catch (error) {
    console.error("Error handling subscription cancellation:", error);
  }
}

async function handleRefund(charge: Stripe.Charge) {
  try {
    // Look up the original session to get projectId
    const paymentIntentId =
      typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;

    if (!paymentIntentId) return;

    const sessions = await stripe.checkout.sessions.list({
      payment_intent: paymentIntentId,
      limit: 1,
    });

    const projectId = sessions.data[0]?.metadata?.projectId;
    if (!projectId || projectId === "live-stream") return;

    // Trigger ISR rebuild so page shows updated stats
    revalidatePath(`/fund/${projectId}`);
  } catch (error) {
    console.error("Error handling refund:", error);
  }
}
