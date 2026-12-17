// Merges a translated file (CSV or XLIFF exported by i18n-export) back into public/i18n/<lang>.json.
//   npm run i18n:import -- ar translation/he-ar.csv        (add --dry to only report)
// CSV: the column "<lang>_professional_translation" is used when filled; otherwise the row is left as is.
// XLIFF: a <target> that differs from the exported draft (or is new) is taken.
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";

const ROOT = path.resolve(import.meta.dirname, "../..");
const [lang, file, flag] = [process.argv[2], process.argv[3], process.argv[4]];
if (!lang || !file) throw new Error("usage: i18n-import <lang> <file.csv|file.xlf> [--dry]");
const target = path.join(ROOT, `public/i18n/${lang}.json`);
const dict: Record<string, string> = JSON.parse(fs.readFileSync(target, "utf8"));
const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");

const incoming = new Map<string, string>();
if (file.toLowerCase().endsWith(".csv")) {
  for (const r of parse(text, { columns: true, relax_column_count: true, skip_empty_lines: true }) as Record<string, string>[]) {
    const t = (r[`${lang}_professional_translation`] ?? "").trim();
    if (t && r.hebrew_source) incoming.set(r.hebrew_source, t);
  }
} else {
  const un = (v: string) => v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const m of text.matchAll(/<source[^>]*>([\s\S]*?)<\/source>\s*<target[^>]*>([\s\S]*?)<\/target>/g)) {
    const he = un(m[1]!), t = un(m[2]!).trim();
    if (t && t !== (dict[he] ?? "").trim()) incoming.set(he, t);
  }
}

let changed = 0, same = 0;
const warn: string[] = [];
for (const [he, t] of incoming) {
  if (/[֐-׿]/.test(t)) warn.push(`נשארו אותיות עבריות: ${he.slice(0, 40)}…`);
  if (t.length > he.length * 3 + 20) warn.push(`תרגום ארוך מאוד: ${he.slice(0, 40)}…`);
  const old = dict[he] ?? "", pad = { l: /^\s*/.exec(old)![0], r: /\s*$/.exec(old)![0] }; // keep the joining spaces of the old value
  const next = pad.l + t + pad.r;
  if (old === next) same++; else { dict[he] = next; changed++; }
}
console.log(`${incoming.size} translations read: ${changed} changed, ${same} identical to the current file`);
for (const w of warn) console.log("אזהרה:", w);
if (flag !== "--dry") {
  fs.writeFileSync(target, JSON.stringify(dict, null, 1), "utf8");
  console.log("public/i18n/" + lang + ".json updated. Run npm run i18n:extract to check for missing fragments.");
}
