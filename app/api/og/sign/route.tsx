import { takeScreenshot } from "../../../lib/screenshot";
import { SIGN_STEPS } from "../../../lib/sign-shared";
import { inlineAsset } from "../../poster/html";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const W = 430;
const H = 540;

function fontFace(weight: number, file: string) {
  return `@font-face{font-family:"Parkinsans";font-style:normal;font-weight:${weight};src:url("${inlineAsset(`fonts/${file}`, "font/woff2")}") format("woff2")}`;
}

function signHtml() {
  const steps = SIGN_STEPS.map((t, i) => `<li><span>${i + 1}</span>${t}</li>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFace(500, "parkinsans-500.woff2")}
${fontFace(700, "parkinsans-700.woff2")}
*{box-sizing:border-box;margin:0;padding:0}
body{width:${W}px;height:${H}px;background:#DDE6F8;font-family:Parkinsans,sans-serif;display:flex;flex-direction:column;justify-content:center;gap:52px;padding:32px;overflow:hidden}
h1{font-weight:700;font-size:44px;line-height:1.05;letter-spacing:-.02em;color:#0F1B33}
ol{list-style:none;display:flex;flex-direction:column;gap:36px}
li{display:flex;align-items:center;gap:14px;font-weight:700;font-size:16.5px;line-height:1.25;color:#1D4ED8}
li span{flex:none;width:36px;height:36px;border-radius:50%;background:#2563EB;color:#fff;font-weight:700;font-size:18px;display:flex;align-items:center;justify-content:center}
.btn{height:64px;border-radius:10px;background:#2563EB;color:#fff;font-weight:500;font-size:20px;display:flex;align-items:center;justify-content:center}
</style></head><body><h1>Sign and send</h1><ol>${steps}</ol><div class="btn">Sign and send</div></body></html>`;
}

export async function GET() {
  try {
    const screenshot = await takeScreenshot({
      path: "about:blank",
      viewport: { width: W, height: H },
      deviceScaleFactor: 3,
      quality: 80,
      waitForTimeout: 500,
      htmlContent: signHtml(),
    });

    return new Response(screenshot, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  } catch (error) {
    console.error("Screenshot failed:", error);
    return Response.redirect(new URL("/images/home/bio.jpeg", "https://peytspencer.com"));
  }
}
