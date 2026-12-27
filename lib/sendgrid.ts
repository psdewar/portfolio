import sgMail from "@sendgrid/mail";
import type { EmailImage } from "./email-image";
import { supporterPortalPath } from "../app/lib/confirm";
import { SUPPORTER_COPY } from "../app/data/supporter-config";

// SDK TS types declare `contentId` (camelCase) but the v3 API requires
// `content_id` (snake_case). Bug: sendgrid-nodejs#1080, unfixed in 8.1.6.
declare module "@sendgrid/helpers/classes/attachment" {
  interface AttachmentData {
    content_id?: string;
  }
}

sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

const FROM_EMAIL = "psd@lyrist.app";
const FROM_NAME = "Peyt Spencer";
const SITE_URL = "https://peytspencer.com";
const FROM = { email: FROM_EMAIL, name: FROM_NAME };

async function trySend(
  msg: Parameters<typeof sgMail.send>[0],
  label: string,
): Promise<boolean> {
  try {
    await sgMail.send(msg);
    return true;
  } catch (error) {
    console.error(`[SendGrid] ${label} error:`, error);
    return false;
  }
}

function emailWrapper(content: string, footerPath = ""): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
  <style>a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;font-size:inherit!important;font-family:inherit!important;font-weight:inherit!important;line-height:inherit!important;}</style>
</head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:480px;margin:0 auto;padding:40px 24px;">
    ${content}
    <div style="padding:32px 0 0;">
      <a href="${SITE_URL}${footerPath}" style="color:#1a1a1a;font-size:16px;text-decoration:none;">peytspencer.com${footerPath}</a>
    </div>
  </div>
</body>
</html>`;
}

function goldHeading(text: string, subtitle?: string): string {
  return `<div style="margin-bottom:28px;">
  <div style="font-size:22px;font-weight:700;color:#1a1a1a;margin-bottom:4px;">${text}</div>
  ${subtitle ? `<div style="color:#7a7a75;font-size:14px;">${subtitle}</div>` : ""}
</div>`;
}

function ctaButton(text: string, href: string): string {
  return `<a href="${href}" style="display:block;text-align:center;background:#d4a553;color:#1a1a1a;padding:14px 24px;text-decoration:none;border-radius:6px;font-weight:600;font-size:16px;">${text}</a>`;
}

function signOff(): string {
  return `<div style="color:#9a9a95;font-size:13px;margin-top:28px;">
  Reply to this email anytime.<br>Peyt
</div>`;
}

export async function sendOtpEmail(params: {
  to: string;
  code: string;
}): Promise<boolean> {
  const { to, code } = params;

  return trySend(
    {
      to,
      from: FROM,
      subject: `${code} - your verification code`,
      text: `Your code: ${code}\n\nExpires in 2 minutes. If you didn't request this, ignore this email.`,
      html: emailWrapper(`
      <div style="color:#7a7a75;font-size:13px;margin-bottom:16px;">Your verification code</div>
      <div style="font-size:36px;font-weight:700;letter-spacing:12px;color:#d4a553;font-family:monospace;margin-bottom:24px;">${code}</div>
      <div style="color:#9a9a95;font-size:13px;">Expires in 2 minutes.</div>
    `),
    },
    "OTP",
  );
}

export async function sendGoLiveEmail(params: {
  to: string;
  firstName: string;
}): Promise<boolean> {
  const result = await sendGoLiveEmailBatch([params]);
  return result.sent > 0;
}

export async function sendGoLiveEmailBatch(
  recipients: Array<{ to: string; firstName: string }>,
): Promise<{ sent: number; failed: number }> {
  if (recipients.length === 0) return { sent: 0, failed: 0 };

  const liveUrl = `${SITE_URL}/live`;

  const messages = recipients.map(({ to, firstName }) => ({
    to,
    from: FROM,
    subject: `${firstName}, I'm live right now`,
    text: `${firstName}, I'm streaming right now. Come through: ${liveUrl}\n\nPeyt`,
    html: emailWrapper(`
      <div style="margin-bottom:20px;">
        <span style="display:inline-block;background:#dc2626;color:#fff;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:4px 10px;border-radius:4px;">LIVE NOW</span>
      </div>
      <div style="font-size:20px;font-weight:700;color:#1a1a1a;margin-bottom:6px;">${firstName}, I'm streaming right now.</div>
      <div style="color:#7a7a75;font-size:15px;margin-bottom:28px;">Come through.</div>
      ${ctaButton("Watch live", liveUrl)}
    `),
  }));

  // One result each: sending the array fails as a whole when some were delivered.
  const results = await Promise.allSettled(messages.map((message) => sgMail.send(message)));
  const failures = results.filter((r) => r.status === "rejected");
  if (failures.length) console.error("[SendGrid] Batch send error:", failures[0].reason);

  return { sent: messages.length - failures.length, failed: failures.length };
}

export async function sendRsvpConfirmation(params: {
  to: string;
  title: string;
  dateLabel: string;
  shortDate: string;
  city: string;
  region: string;
  doorLabel: string;
  venueName?: string;
  address?: string;
  ics: { filename: string; content: string };
}): Promise<boolean> {
  const { to, title, dateLabel, shortDate, city, region, doorLabel, venueName, address, ics } =
    params;
  const downloadUrl = `${SITE_URL}/2025/singles-and-16s`;
  const subject = `Your ticket: ${shortDate} in ${city}`;
  const mapsUrl = address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
    : "";
  const placeHtml = address
    ? `<a href="${mapsUrl}" style="color:inherit;text-decoration:none;">${address}</a>`
    : `${city}, ${region}`;
  const venueHtml = venueName ? `${venueName}<br>` : "";
  const venueText = venueName ? `${venueName}\n` : "";

  return trySend(
    {
      to,
      from: FROM,
      subject,
      text: `Thanks for RSVPing to my rap concert for all ages.\n\n${title}\n\n${dateLabel}\n${doorLabel}\n${venueText}${address ?? `${city}, ${region}`}\n\nI sent you my 2025 Singles & 16s Pack: 6 songs and a lyricbook!\nDownload my music: ${downloadUrl}\n\npeytspencer.com`,
      html: emailWrapper(`
      <div style="font-size:16px;line-height:1.55;color:#1a1a1a;">
        <p style="margin:0 0 6px;">Thanks for RSVPing to my rap concert for all ages.</p>
        <div style="border:1px dashed #d4a553;border-radius:6px;padding:18px 20px;margin-bottom:24px;">
          <div style="color:#d4a553;font-size:11px;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:8px;">Your ticket</div>
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;margin-bottom:16px;">${title}</div>
          <p style="margin:0;"><b>${dateLabel}</b><br>${doorLabel}<br>${venueHtml}${placeHtml}</p>
        </div>
        <p style="margin:0 0 16px;">I sent you my 2025 Singles &amp; 16s Pack: 6 songs and a lyricbook!</p>
        ${ctaButton("Download my music", downloadUrl)}
      </div>
    `),
      attachments: [
        {
          content: Buffer.from(ics.content).toString("base64"),
          filename: ics.filename,
          type: "text/calendar",
          disposition: "attachment",
        },
      ],
    },
    "RSVP",
  );
}

export async function sendSponsorSubmission(params: {
  name: string;
  email: string;
  city: string;
  items: string[];
}): Promise<boolean> {
  const { name, email, city, items } = params;

  const itemsHtml = items
    .map(
      (item) =>
        `<li style="color:#1a1a1a;font-size:15px;margin-bottom:8px;">${item}</li>`,
    )
    .join("");

  const itemsText = items.map((item) => `  - ${item}`).join("\n");

  return trySend(
    {
      to: FROM_EMAIL,
      from: FROM,
      replyTo: email,
      subject: `Concert Support - ${city}`,
      text: `Concert support submission from ${name} (${email})\nCity: ${city}\n\nItems:\n${itemsText}`,
      html: emailWrapper(`
      ${goldHeading("Concert Support", city)}

      <div style="margin-bottom:20px;">
        <div style="color:#d4a553;font-size:11px;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:4px;">From</div>
        <div style="color:#1a1a1a;font-size:15px;font-weight:600;">${name}</div>
        <div style="color:#7a7a75;font-size:14px;">${email}</div>
      </div>

      <div style="margin-bottom:28px;">
        <div style="color:#d4a553;font-size:11px;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:8px;">Support Offered</div>
        <ul style="margin:0;padding-left:20px;">${itemsHtml}</ul>
      </div>

      ${signOff()}
    `),
    },
    "Sponsor submission",
  );
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendShowBlast(params: {
  recipients: Array<{ email: string; name: string }>;
  subject: string;
  body: string;
  sendAt?: number;
  image?: EmailImage;
}): Promise<{ sent: number; failed: number; error?: string }> {
  const { recipients, subject, body, sendAt, image } = params;
  if (recipients.length === 0) return { sent: 0, failed: 0 };

  const linkify = (text: string) =>
    text.replace(
      /(?<![\w@.])(?:https?:\/\/)?(?:[\w-]+\.)+[\w]{2,}(?:\/[^\s]*)?/g,
      (match) => {
        const href = match.startsWith("http") ? match : `https://${match}`;
        return `<a href="${href}" style="color:#d4a553;text-decoration:none;">${match}</a>`;
      },
    );

  const boldify = (text: string) =>
    text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");

  const extractMarkdownLinks = (text: string) => {
    const links: string[] = [];
    const withPlaceholders = text.replace(
      /\[([^\]]+)\]\(((?:https?:\/\/)?(?:[\w-]+\.)+[\w]{2,}[^\s)]*)\)/g,
      (_match, label, url) => {
        const href = url.startsWith("http") ? url : `https://${url}`;
        links.push(
          `<a href="${href}" style="color:#d4a553;text-decoration:none;">${boldify(label)}</a>`,
        );
        return `\x00${links.length - 1}\x00`;
      },
    );
    return { withPlaceholders, links };
  };

  const renderParagraphs = (text: string) =>
    text
      .split("\n\n")
      .map((p) => {
        const { withPlaceholders, links } = extractMarkdownLinks(
          escapeAttr(p),
        );
        const withLinks = linkify(boldify(withPlaceholders)).replace(
          /\x00(\d+)\x00/g,
          (_match, i) => links[Number(i)],
        );
        return `<div style="color:#1a1a1a;font-size:15px;line-height:1.6;margin-bottom:16px;">${withLinks.replace(/\n/g, "<br>")}</div>`;
      })
      .join("");

  const stripBold = (text: string) => text.replace(/\*\*([^*\n]+)\*\*/g, "$1");

  const stripMarkdownLinks = (text: string) =>
    text.replace(
      /\[([^\]]+)\]\(((?:https?:\/\/)?(?:[\w-]+\.)+[\w]{2,}[^\s)]*)\)/g,
      (_match, label, url) => {
        const bareLabel = label.replace(/^https?:\/\//, "");
        const bareUrl = url.replace(/^https?:\/\//, "");
        return bareUrl.startsWith(bareLabel) ? label : `${label} (${url})`;
      },
    );

  const plainTextify = (text: string) => stripMarkdownLinks(stripBold(text));

  const cid = "hero-image";
  const heroImg = image
    ? `<img src="cid:${cid}" alt="${escapeAttr(image.alt || "")}" width="432" style="display:block;width:100%;max-width:432px;height:auto;margin:0 auto 24px;border-radius:6px;" />`
    : "";
  const heroLink = image?.link?.trim();
  const imgTag =
    heroImg && heroLink
      ? `<a href="${escapeAttr(heroLink.startsWith("http") ? heroLink : `https://${heroLink}`)}" target="_blank" style="display:block;text-decoration:none;">${heroImg}</a>`
      : heroImg;

  const IMAGE_MARKER = "[image]";
  let htmlBody: string;
  if (image && body.includes(IMAGE_MARKER)) {
    htmlBody = body.split(IMAGE_MARKER).map(renderParagraphs).join(imgTag);
  } else {
    htmlBody = `${imgTag}${renderParagraphs(body)}`;
  }

  const textBody = image
    ? plainTextify(body).split(IMAGE_MARKER).join(`\n${IMAGE_MARKER}\n`)
    : plainTextify(body);

  const msg: Parameters<typeof sgMail.send>[0] = {
    personalizations: recipients.map((r) => ({ to: [{ email: r.email }] })),
    from: FROM,
    subject,
    text: textBody,
    html: emailWrapper(
      `${htmlBody}<div style="color:#9a9a95;font-size:13px;margin-top:28px;">Reply to this email anytime.</div>`,
    ),
    ...(image
      ? {
          attachments: [
            {
              filename: image.filename,
              type: image.type,
              content: image.base64,
              disposition: "inline",
              content_id: cid,
            },
          ],
        }
      : {}),
    ...(sendAt ? { sendAt } : {}),
  };

  try {
    await sgMail.send(msg);
    return { sent: recipients.length, failed: 0 };
  } catch (error) {
    const sgError = error as {
      response?: {
        body?: { errors?: Array<{ message?: string; field?: string }> };
      };
      message?: string;
    };
    console.error(
      "[SendGrid] Show blast error:",
      sgError?.message,
      JSON.stringify(sgError?.response?.body, null, 2),
    );
    const sgMessage =
      sgError?.response?.body?.errors
        ?.map((e) => `${e.field || "?"}: ${e.message}`)
        .join("; ") ||
      sgError?.message ||
      "SendGrid send failed";
    return { sent: 0, failed: recipients.length, error: sgMessage };
  }
}

export async function sendDownloadEmail(params: {
  to: string;
  productName: string;
  title: string;
  downloadUrl: string;
  expiresIn?: string;
  trackSlug?: string;
}): Promise<boolean> {
  const { to, productName, title, downloadUrl, expiresIn = "30 days", trackSlug } = params;

  return trySend(
    {
      to,
      from: FROM,
      subject: productName,
      text: `${title} is yours. Thank you for buying it straight from me!\n\nDownload it here:\n${downloadUrl}\n\nThis link expires in ${expiresIn}.`,
      html: emailWrapper(`
      ${goldHeading(`${title} is yours. Thank you for buying it straight from me!`)}

      <div style="margin-bottom:10px;">${ctaButton("Download", downloadUrl)}</div>
      <div style="text-align:center;color:#9a9a95;font-size:12px;">Link expires in ${expiresIn}.</div>
    `, trackSlug && `/${trackSlug}`),
    },
    "Download",
  );
}

export async function sendSupporterWelcomeEmail(params: {
  to: string;
  claimPath: string;
}): Promise<boolean> {
  const { to, claimPath } = params;
  const claimUrl = `${SITE_URL}${claimPath}`;
  const portalUrl = `${SITE_URL}${supporterPortalPath(to)}`;

  return trySend(
    {
      to,
      from: FROM,
      subject: "You're in. Thank you.",
      text: `You're in. Thank you.\n\n${SUPPORTER_COPY.welcomeLine}\n\n${claimUrl}\n\nThis link signs you in on any device.\n\nManage your subscription: ${portalUrl}\n\nPeyt`,
      html: emailWrapper(`
      ${goldHeading("You're in. Thank you.", SUPPORTER_COPY.welcomeLine)}

      <div style="margin-bottom:10px;">${ctaButton(SUPPORTER_COPY.welcomeCta, claimUrl)}</div>
      <div style="text-align:center;color:#9a9a95;font-size:12px;margin-bottom:28px;">This link signs you in on any device.</div>

      <div style="border-top:1px solid #ebebeb;padding-top:20px;">
        <a href="${portalUrl}" style="color:#d4a553;text-decoration:none;font-size:14px;font-weight:500;">Manage your subscription</a>
      </div>

      ${signOff()}
    `),
    },
    "SupporterWelcome",
  );
}

export async function sendSignedLetter(params: {
  title: string;
  signerName: string;
  pdf: Buffer;
  fileName: string;
}): Promise<boolean> {
  const { title, signerName, pdf, fileName } = params;
  return trySend(
    {
      to: process.env.RECIPIENT!,
      from: FROM,
      subject: `Signed: ${title} (${signerName})`,
      text: `${signerName} signed "${title}". The signed PDF is attached.`,
      attachments: [
        {
          content: pdf.toString("base64"),
          filename: fileName,
          type: "application/pdf",
          disposition: "attachment",
        },
      ],
    },
    "Signed letter",
  );
}

export async function sendVerseArrived(params: {
  name: string;
  songTitle: string;
  fileName: string;
}): Promise<boolean> {
  const { name, songTitle, fileName } = params;
  return trySend(
    {
      to: process.env.RECIPIENT!,
      from: FROM,
      subject: `${name} sent a verse for ${songTitle}`,
      text: `${fileName}\n\nhttps://peytspencer.com/admin/verses`,
    },
    "Verse arrived",
  );
}
