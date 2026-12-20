import fs from "node:fs";
import path from "node:path";
import { takeScreenshot } from "../../../../lib/screenshot";
import { getVerseSong } from "../../../../lib/verse";
import { inlineAsset } from "../../../poster/html";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const W = 1200;
const H = 630;

const FONT = `data:font/woff2;base64,${fs
  .readFileSync(path.join(process.cwd(), "app/fonts/EpundaSans-VariableFont_wght.woff2"))
  .toString("base64")}`;

function verseHtml(cover: string) {
  const mime = cover.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:"Epunda Sans";font-style:normal;font-weight:300 900;src:url("${FONT}") format("woff2")}
*{box-sizing:border-box;margin:0;padding:0}
body{width:${W}px;height:${H}px;background:#fff;color:#0F1E33;font-family:"Epunda Sans",sans-serif;display:flex;overflow:hidden}
img{flex:none;width:${H}px;height:${H}px;object-fit:cover;display:block;background:#e9eef5}
.text{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding:0 56px}
h1{font-weight:800;font-size:80px;line-height:1.1;letter-spacing:-0.02em;text-wrap:balance}
</style></head><body><img src="${inlineAsset(cover.replace(/^\//, ""), mime)}" alt=""><div class="text"><h1>Peyt Spencer invited you to collaborate</h1></div></body></html>`;
}

export async function GET(_req: Request, { params }: { params: Promise<{ song: string }> }) {
  const { song: id } = await params;
  const song = getVerseSong(id);
  if (!song) return new Response("Not found", { status: 404 });
  try {
    const screenshot = await takeScreenshot({
      path: "about:blank",
      viewport: { width: W, height: H },
      deviceScaleFactor: 2,
      quality: 85,
      waitForTimeout: 500,
      htmlContent: verseHtml(song.cover),
    });

    return new Response(screenshot, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  } catch (error) {
    console.error("Screenshot failed:", error);
    return Response.redirect(new URL(song.cover, "https://peytspencer.com"));
  }
}
