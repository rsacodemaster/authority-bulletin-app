// Bulletin → PDF: renders the same HTML the user sees in a headless copy of the locally installed
// Edge or Chrome (no extra download), on the bulletin's own 130×210 mm page size.
import fs from "node:fs";
import path from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import { deflateSync, inflateSync } from "node:zlib";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe"),
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
].filter((p): p is string => !!p);

export const browserPath = () => CANDIDATES.find((p) => fs.existsSync(p)) ?? null;

let browser: Promise<Browser> | null = null;
/** Tries every installed Edge / Chrome in turn: a browser that is busy or refuses to start headless (for example Edge while the
 *  user's own Edge is updating) must not block the export when another one is installed. */
async function launchAny(): Promise<Browser> {
  const found = CANDIDATES.filter((p) => fs.existsSync(p));
  if (!found.length) throw new Error("לא נמצא דפדפן Edge או Chrome במחשב. אפשר להגדיר את הנתיב במשתנה CHROME_PATH.");
  let last: unknown;
  for (const exe of found) {
    try {
      return await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"] });
    } catch (e) { last = e; }
  }
  throw last;
}
function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = launchAny();
    browser.then((b) => b.on("disconnected", () => { browser = null; })).catch(() => { browser = null; });
  }
  return browser;
}

export async function bulletinPdf(port: number, code: number, lang = "he"): Promise<Buffer> {
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.goto(`http://localhost:${port}/?pdf=1&lang=${lang}#${code}`, { waitUntil: "networkidle0", timeout: 120_000 });
    await page.waitForFunction("window.__bulletinReady === true", { timeout: 120_000 });
    await page.evaluate("document.fonts.ready");
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, width: "130mm", height: "210mm", margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    return slim(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Chrome writes every path coordinate with 7 significant digits. Rounding to what a print can show (0.1 unit above 100, 0.01 above 10, 0.001 below),
 *  then repacking the file (object streams, flate), shrinks the vector maps without any visible change. */
async function slim(pdf: Uint8Array): Promise<Buffer> {
  try {
    const doc = await PDFDocument.load(pdf, { updateMetadata: false });
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of("Subtype")) || obj.dict.get(PDFName.of("Type"))) continue;
      const filter = obj.dict.get(PDFName.of("Filter"));
      if (!(filter instanceof PDFName) || filter.asString() !== "/FlateDecode" || obj.dict.get(PDFName.of("DecodeParms"))) continue;
      const text = Buffer.from(inflateSync(obj.contents)).toString("latin1");
      if (!/ (m|l|c) /.test(text)) continue;
      const out = text.replace(/-?\d+\.\d{2,}/g, (n) => {
        const a = Math.abs(Number(n)), d = a >= 100 ? 1 : a >= 10 ? 2 : 3;
        return String(Number(Number(n).toFixed(d)));
      });
      const z = deflateSync(Buffer.from(out, "latin1"), { level: 9 });
      obj.dict.set(PDFName.of("Length"), PDFNumber.of(z.length));
      (obj as unknown as { contents: Uint8Array }).contents = z;
    }
    const small = await doc.save({ useObjectStreams: true });
    return Buffer.from(small.length < pdf.length ? small : pdf);
  } catch {
    return Buffer.from(pdf);
  }
}
