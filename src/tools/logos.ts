/**
 * Local-authority logo collector & normalizer.
 *
 * Reads resources/logo-sources.csv (code,name,status,website,logo_url,note).
 *  - logo_url given  → download it.
 *  - only website    → open the home page, pick the most logo-like <img>/<svg>, download it.
 * Every logo is trimmed and fitted into a uniform 512×512 transparent PNG.
 *
 * Output (default: ../לוגו רשויות next to the app folder):
 *   <code>_<name>.png       normalized logo
 *   _originals/<code>.<ext> the file exactly as published by the authority
 *   _index.csv              source page, image URL, original format/size, result
 *   _contact_sheet.png      all logos on one sheet, for visual QA
 *
 * Usage:  npm run logos [-- --out <dir>] [--only 3000,5000] [--force]
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import sharp, { type OverlayOptions } from "sharp";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.resolve(arg("--out") ?? path.join(APP, "..", "לוגו רשויות"));
const ONLY = new Set((arg("--only") ?? "").split(",").filter(Boolean));
const FORCE = args.includes("--force");
const SIZE = 512, PAD = 24, TILE = 128;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

type Row = { code: string; name: string; status: string; website: string; logo_url: string; note: string };
type Res = { status: number; type: string; body: Buffer; url: string };

function get(url: string, insecure = false, hops = 0): Promise<Res> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request(u, {
      method: "GET", timeout: 20000, rejectUnauthorized: !insecure, insecureHTTPParser: true,
      headers: { "User-Agent": UA, Accept: "*/*", "Accept-Encoding": "gzip, deflate, br", "Accept-Language": "he,en;q=0.8", Referer: `${u.protocol}//${u.host}/` },
    }, (res) => {
      const loc = res.headers.location;
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc && hops < 6) {
        res.resume();
        return resolve(get(new URL(loc, u).href, insecure, hops + 1));
      }
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        let body = Buffer.concat(chunks);
        const enc = res.headers["content-encoding"];
        try {
          if (enc === "gzip") body = zlib.gunzipSync(body);
          else if (enc === "deflate") body = zlib.inflateSync(body);
          else if (enc === "br") body = zlib.brotliDecompressSync(body);
        } catch { /* keep raw */ }
        resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), body, url: u.href });
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

/** https → (bad certificate chain) insecure https → http */
async function fetchAny(url: string): Promise<Res> {
  try { return await get(url); } catch (e) {
    try { return await get(url, true); } catch {
      if (url.startsWith("https:")) return get(url.replace(/^https:/, "http:"), true);
      throw e;
    }
  }
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const attr = (tag: string, n: string) => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : ""; };
const BAD = /butterfly|nagish|interlogo|onecity|one-city|barko|vee_|facebook|whatsapp|instagram|youtube|twitter|banner|icon-|access|נגיש|sector|gov-logo|digital-israel|loader|spinner|pixel|1x1|captcha/i;

/** Pick the most logo-like image on a home page (same scoring as the browser survey). */
function pickLogo(html: string, pageUrl: string): string | null {
  const baseTag = html.match(/<base\b[^>]*>/i);
  const base = baseTag && attr(baseTag[0], "href") ? new URL(attr(baseTag[0], "href"), pageUrl).href : pageUrl;
  let best: string | null = null, bestScore = 0;
  const re = /<img\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[0];
    let src = attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || (attr(tag, "srcset").split(/\s+/)[0] ?? "");
    if (!src || src.startsWith("data:")) continue;
    const before = html.slice(Math.max(0, m.index - 400), m.index);
    const alt = attr(tag, "alt");
    const text = `${alt} ${attr(tag, "class")} ${attr(tag, "id")} ${src}`;
    let s = 0;
    if (/logo|לוגו|סמל/i.test(text)) s += 4;
    else if (/class\s*=\s*["'][^"']*logo/i.test(before.slice(-200))) s += 3;
    if (/עירי|מועצה|مجلس|بلدية/.test(alt)) s += 2;
    if (/<header\b/i.test(html.slice(0, m.index)) && !/<\/header>/i.test(html.slice(html.slice(0, m.index).lastIndexOf("<header"), m.index))) s += 1;
    if (m.index < html.length * 0.25) s += 1;
    if (BAD.test(text)) s -= 6;
    if (s > bestScore) { bestScore = s; best = src; }
  }
  if (best && bestScore >= 4) return new URL(best, base).href;
  const svg = html.match(/class\s*=\s*["'][^"']*logo[^"']*["'][^>]*>\s*(?:<a[^>]*>\s*)?(<svg[\s\S]*?<\/svg>)/i);
  if (svg) return "inline-svg:" + svg[1];
  if (best && bestScore >= 2) return new URL(best, base).href;
  const og = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i);
  if (og) { const c = attr(og[0], "content"); if (c && /logo/i.test(c)) return new URL(c, base).href; }
  const touch = html.match(/<link[^>]+rel=["']apple-touch-icon[^>]*>/i);
  if (touch) return new URL(attr(touch[0], "href"), base).href;
  return best ? new URL(best, base).href : null;
}

function sniff(buf: Buffer, type: string): string {
  const head = buf.subarray(0, 512).toString("utf8").trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg")) || /svg/.test(type)) return "svg";
  if (buf[0] === 0x89 && buf[1] === 0x50) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (head.startsWith("GIF8")) return "gif";
  if (head.startsWith("RIFF") && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1) return "ico";
  if (/^<(!doctype|html)/i.test(head)) return "html";
  return type.split("/")[1]?.split(";")[0] || "bin";
}

async function normalize(buf: Buffer, fmt: string, onDark = false): Promise<Buffer> {
  const opts = fmt === "svg" ? { density: 600 } : {};
  let img = sharp(buf, { ...opts, animated: false }).ensureAlpha();
  try { img = sharp(await img.trim({ threshold: 12 }).png().toBuffer()); } catch { /* blank or tiny image */ }
  if (onDark) {
    // Logo published for a dark header (white artwork): recolor the white parts dark so it reads on white paper.
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 0 && data[i]! > 200 && data[i + 1]! > 200 && data[i + 2]! > 200) { data[i] = 31; data[i + 1] = 42; data[i + 2] = 68; }
    }
    img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  const inner = SIZE - 2 * PAD;
  return img
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 }, withoutEnlargement: false })
    .extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const safe = (s: string) => s.replace(/"/g, "״").replace(/[<>:\\/|?*]/g, "-").trim();
const csvCell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

async function contactSheet(items: { code: string; file: string | null }[]) {
  const cols = 16, labelH = 22, cellH = TILE + labelH;
  const rows = Math.ceil(items.length / cols);
  const comps: OverlayOptions[] = [];
  for (let i = 0; i < items.length; i++) {
    const x = (i % cols) * TILE, y = Math.floor(i / cols) * cellH;
    const it = items[i]!;
    if (it.file && fs.existsSync(it.file)) comps.push({ input: await sharp(it.file).resize(TILE - 8, TILE - 8, { fit: "contain", background: "#fff0" }).toBuffer(), left: x + 4, top: y + 4 });
    else comps.push({ input: Buffer.from(`<svg width="${TILE}" height="${TILE}" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="${TILE - 8}" height="${TILE - 8}" fill="#fde2e2"/><text x="64" y="70" font-size="18" text-anchor="middle" font-family="Arial" fill="#b00">MISSING</text></svg>`), left: x, top: y });
    comps.push({ input: Buffer.from(`<svg width="${TILE}" height="${labelH}" xmlns="http://www.w3.org/2000/svg"><text x="64" y="16" font-size="14" text-anchor="middle" font-family="Arial" fill="#333">${it.code}</text></svg>`), left: x, top: y + TILE });
  }
  await sharp({ create: { width: cols * TILE, height: rows * cellH, channels: 4, background: "#ffffff" } })
    .composite(comps).png().toFile(path.join(OUT, "_contact_sheet.png"));
}

async function main() {
  const src = fs.readFileSync(path.join(APP, "resources", "logo-sources.csv"), "utf8").replace(/^﻿/, "");
  const rows = parse(src, { columns: true, skip_empty_lines: true, relax_quotes: true }) as Row[];
  fs.mkdirSync(path.join(OUT, "_originals"), { recursive: true });
  const idxPath = path.join(OUT, "_index.csv");
  const prev = new Map<string, { line: string; image: string; result: string }>();
  if (fs.existsSync(idxPath)) {
    const lines = fs.readFileSync(idxPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter(Boolean);
    for (const line of lines) {
      const [rec] = parse(line, { relax_quotes: true, relax_column_count: true }) as string[][];
      if (rec) prev.set(rec[0]!, { line, image: rec[4] ?? "", result: rec[7] ?? "" });
    }
  }

  const results = new Map<string, string>();
  const sheet: { code: string; file: string | null }[] = [];
  let ok = 0, fail = 0;
  const todo = rows.filter((r) => !ONLY.size || ONLY.has(r.code));
  const queue = [...todo];
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      const outFile = path.join(OUT, `${r.code}_${safe(r.name)}.png`);
      const rec = { page: r.website ? `https://${r.website}/` : "", image: r.logo_url, fmt: "", w: 0, h: 0, result: "" };
      try {
        const p = prev.get(r.code);
        const unchanged = p && p.result.startsWith("ok") && (!r.logo_url || p.image === r.logo_url);
        if (!FORCE && !ONLY.size && fs.existsSync(outFile) && unchanged) { results.set(r.code, p.line); ok++; continue; }
        if (/^MANUAL/i.test(r.note) && !r.logo_url) { if (fs.existsSync(outFile)) fs.unlinkSync(outFile); throw new Error(r.note); }
        if (!r.logo_url && !r.website) throw new Error("no official website found");
        let imgUrl = r.logo_url;
        if (!imgUrl) {
          const page = await fetchAny(rec.page);
          if (page.status >= 400) throw new Error(`home page HTTP ${page.status}`);
          const pick = pickLogo(page.body.toString("utf8"), page.url);
          if (!pick) throw new Error("no logo found on home page");
          imgUrl = pick;
        }
        let buf: Buffer, type = "";
        if (imgUrl.startsWith("inline-svg:")) { buf = Buffer.from(imgUrl.slice(11)); type = "image/svg+xml"; rec.image = "(inline SVG on home page)"; }
        else {
          const res = await fetchAny(imgUrl);
          if (res.status >= 400) throw new Error(`image HTTP ${res.status}`);
          buf = res.body; type = res.type; rec.image = res.url;
        }
        rec.fmt = sniff(buf, type);
        if (rec.fmt === "html") throw new Error("image URL returned an HTML page");
        if (rec.fmt !== "svg") { const meta = await sharp(buf).metadata(); rec.w = meta.width ?? 0; rec.h = meta.height ?? 0; }
        for (const f of fs.readdirSync(path.join(OUT, "_originals"))) if (f.startsWith(`${r.code}.`)) fs.unlinkSync(path.join(OUT, "_originals", f));
        fs.writeFileSync(path.join(OUT, "_originals", `${r.code}.${rec.fmt}`), buf);
        fs.writeFileSync(outFile, await normalize(buf, rec.fmt, /on-dark/i.test(r.note)));
        rec.result = rec.fmt !== "svg" && Math.max(rec.w, rec.h) < 120 ? "ok (low resolution source)" : "ok";
        ok++;
      } catch (e) {
        rec.result = "FAILED: " + (e as Error).message; fail++;
      }
      results.set(r.code, [r.code, r.name, r.status, rec.page, rec.image, rec.fmt, rec.w ? `${rec.w}x${rec.h}` : "", rec.result, r.note, new Date().toISOString().slice(0, 10)].map(csvCell).join(","));
      process.stdout.write(`${rec.result.startsWith("ok") ? "✓" : "✗"} ${r.code} ${r.name} ${rec.result.startsWith("ok") ? "" : rec.result}\n`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));

  const header = "code,name,status,source_page,image_url,original_format,original_size,result,note,retrieved";
  // Same image used for two authorities = a wrong pick somewhere.
  const byHash = new Map<string, string[]>();
  for (const f of fs.readdirSync(path.join(OUT, "_originals"))) {
    const h = createHash("sha1").update(fs.readFileSync(path.join(OUT, "_originals", f))).digest("hex");
    byHash.set(h, [...(byHash.get(h) ?? []), f.split(".")[0]!]);
  }
  const dup = new Map<string, string>();
  for (const codes of byHash.values()) if (codes.length > 1) for (const c of codes) dup.set(c, codes.filter((x) => x !== c).join("/"));
  if (dup.size) console.log(`\n⚠ Identical images for different authorities: ${[...new Set([...dup.entries()].map(([c, o]) => [c, ...o.split("/")].sort().join("=")))].join(", ")}`);
  const all = rows.map((r) => {
    let line = results.get(r.code) ?? prev.get(r.code)?.line;
    if (line && dup.has(r.code)) line = line.replace(/,ok[^,]*,/, `,CHECK: same image as ${dup.get(r.code)},`);
    return line;
  }).filter(Boolean);
  fs.writeFileSync(idxPath, "﻿" + [header, ...all].join("\r\n"), "utf8");
  for (const r of rows) { const f = path.join(OUT, `${r.code}_${safe(r.name)}.png`); sheet.push({ code: r.code, file: fs.existsSync(f) ? f : null }); }
  await contactSheet(sheet);
  console.log(`\nDone: ${ok} ok, ${fail} failed → ${OUT}`);
  console.log("Check _contact_sheet.png and the 'result' column in _index.csv.");
}

main().catch((e) => { console.error(e); process.exit(1); });
