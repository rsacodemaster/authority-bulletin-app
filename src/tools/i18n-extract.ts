// Collects every Hebrew text fragment of the bulletin sources (src/client/*.ts) into public/i18n/catalog.json
// and reports which fragments each language file (public/i18n/<lang>.json) still lacks.
//   npm run i18n:extract
// A fragment is a run of Hebrew text bounded by HTML tags, ${...} expressions, quotes or backticks. Translation files map the exact
// Hebrew fragment to its translation; values and tags stay outside the fragments.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
// Client renderers plus the server modules whose Hebrew strings travel inside the report JSON (notes, labels, warnings).
const FILES = [
  ...["bulletin.ts", "widgets.ts", "charts.ts", "pptx.ts"].map((f) => path.join(ROOT, "src/client", f)),
  ...["report.ts", "insights.ts", "regional.ts", "profile-sf.ts", "profile-gis.ts", "persons.ts", "zones.ts", "superfile.ts"].map((f) => path.join(ROOT, "src/server", f)),
];
// A straight double quote belongs to the text only as a Hebrew abbreviation mark between two letters (הלמ"ס); otherwise it ends the fragment.
const RUN = /[֐-׿](?:[֐-׿0-9 ,.:;()'״׳\-–\/%·…!?*+&]|(?<=[א-ת])"(?=[א-ת]))*/g;

const frags = new Map<string, number>();
for (const f of FILES) {
  const src = fs.readFileSync(f, "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const m of code.matchAll(RUN)) {
    const t = m[0].replace(/["'*+&]+$/g, "").trim();
    if (t.replace(/[^א-ת]/g, "").length < 2) continue;
    frags.set(t, (frags.get(t) ?? 0) + 1);
  }
}
// Whole texts that come from the database: comparison group names and the methodology / exception notes of the authority file.
const NOTES_CSV = path.join(ROOT, "source-data/דמוגרפיה/RASHUYOT_PR_notes.csv");
const groupEn: Record<string, string> = {};
if (fs.existsSync(NOTES_CSV)) {
  const { parse } = await import("csv-parse/sync");
  const recs = parse(fs.readFileSync(NOTES_CSV, "utf8").replace(/^﻿/, ""), { columns: true, relax_column_count: true }) as Record<string, string>[];
  for (const r of recs) {
    for (const t of r.kind === "group" ? [r.name_he] : r.kind === "method" || r.kind === "exception" ? [r.text, r.category] : []) {
      const k = (t ?? "").trim();
      if (!k) continue;
      frags.set(k, 1);
      if (r.kind === "group" && r.name_en) groupEn[k] = r.name_en;
    }
  }
}
const keys = [...frags.keys()].sort((a, b) => b.length - a.length);
const dir = path.join(ROOT, "public/i18n");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "catalog.json"), JSON.stringify(keys, null, 1), "utf8");
console.log(`catalog.json: ${keys.length} fragments`);
for (const lang of ["en", "ar", "ru"]) {
  const file = path.join(dir, `${lang}.json`);
  const have: Record<string, string> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  if (lang === "en") for (const [k, v] of Object.entries(groupEn)) have[k] ??= v; // official English group names from the authority file
  if (lang === "en") fs.writeFileSync(file, JSON.stringify(have, null, 1), "utf8");
  const missing = keys.filter((k) => have[k] === undefined);
  fs.writeFileSync(path.join(dir, `missing.${lang}.json`), JSON.stringify(missing, null, 1), "utf8");
  console.log(`${lang}: ${keys.length - missing.length}/${keys.length} translated, ${missing.length} missing`);
}
