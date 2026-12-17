// Exports the bulletin's Hebrew text fragments for a professional translator:
//   translation/he-<lang>.xlf   XLIFF 1.2 (opens in every CAT tool: Trados, memoQ, OmegaT, Smartling, ...)
//   translation/he-<lang>.csv   Excel-friendly CSV (UTF-8 with BOM)
//   npm run i18n:extract && npm run i18n:export -- ar
// Re-import the translated file with `npm run i18n:import -- ar translation/he-ar.csv` (or the .xlf).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const lang = process.argv[2] ?? "ar";
const LANG_NAME: Record<string, string> = { en: "אנגלית", ar: "ערבית", ru: "רוסית" };
if (!LANG_NAME[lang]) throw new Error(`שפה לא נתמכת: ${lang}`);

const FILES = [
  ...["bulletin.ts", "widgets.ts", "charts.ts", "pptx.ts"].map((f) => path.join(ROOT, "src/client", f)),
  ...["report.ts", "insights.ts", "regional.ts", "profile-sf.ts", "profile-gis.ts", "persons.ts", "zones.ts", "superfile.ts"].map((f) => path.join(ROOT, "src/server", f)),
];
// Page functions of bulletin.ts, as the reader sees them (sections the translator can look up in the PDF).
const PAGE: Record<string, string> = {
  pProfileR: "פרופיל הרשות", pAccidentsR: "תאונות דרכים", pCasualtiesR: "נפגעים", pRoadR: "מאפייני הדרך", pPedestriansR: "הולכי רגל",
  pRiskR: "קבוצות סיכון ומשתמשי דרך", pPeersR: "השוואה בין רשויות", pRanking: "דירוג ארצי", pGeo: "מפה ואזורי תנועה", pHotspots: "מוקדי תאונות",
  pUsers: "משתמשי דרך", pPedDeep: "הולכי רגל (העמקה)", pDrivers: "נהגים ותנאי תאונה", pMatrix: "מי פוגע במי", pRecs: "המלצות", pAbout: "הגדרות, שיטה ומקורות",
};

const catalog: string[] = JSON.parse(fs.readFileSync(path.join(ROOT, "public/i18n/catalog.json"), "utf8"));
const have: Record<string, string> = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${lang}.json`), "utf8"));

const sources = FILES.map((f) => {
  const src = fs.readFileSync(f, "utf8");
  return { file: path.basename(f), code: src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1") };
});

type Unit = { id: string; he: string; draft: string; section: string; context: string; order: number };
// Fragments the dictionary deliberately maps to an empty string are code leftovers (column names, separators): not text for translation.
const units: Unit[] = catalog.filter((he) => have[he] !== "").map((he, i) => {
  for (const s of sources) {
    const at = s.code.indexOf(he);
    if (at < 0) continue;
    const before = s.code.slice(0, at);
    const fn = [...before.matchAll(/function\s+(\w+)/g)].pop()?.[1] ?? "";
    const ls = before.lastIndexOf("\n") + 1, le = s.code.indexOf("\n", at);
    const line = s.code.slice(ls, le < 0 ? undefined : le)
      .replace(/\$\{[^}]*\}/g, "{…}").replace(/<[^>]+>/g, " ").replace(/[`'"]\s*[,;)\]}]*\s*$/g, "").replace(/\s+/g, " ").trim();
    const section = s.file === "bulletin.ts" ? PAGE[fn] ?? "כללי (תוויות, מקורות, רכיבים משותפים)" : s.file === "pptx.ts" ? "מצגת PowerPoint" : s.file === "widgets.ts" || s.file === "charts.ts" ? "רכיבי גרף" : "טקסט מחושב בשרת";
    return { id: crypto.createHash("sha1").update(he).digest("hex").slice(0, 8), he, draft: have[he] ?? "", section, context: line.length > 220 ? line.slice(0, 220) + "…" : line, order: sources.indexOf(s) * 1e7 + at };
  }
  // text that comes from the database (authority file: comparison group names, methodology and exception notes)
  return { id: crypto.createHash("sha1").update(he).digest("hex").slice(0, 8), he, draft: have[he] ?? "", section: "קובץ הרשויות (שמות קבוצות והערות שיטה)", context: "", order: 1e9 + i };
}).sort((a, b) => a.order - b.order);

const outDir = path.join(ROOT, "translation");
fs.mkdirSync(outDir, { recursive: true });

// ---------- CSV ----------
const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
const head = ["id", "section", "hebrew_source", `${lang}_current_draft`, `${lang}_professional_translation`, "translator_note", "context_sentence"];
const csv = [head.join(","), ...units.map((u) => [u.id, u.section, u.he, u.draft, "", "", u.context].map(q).join(","))].join("\r\n");
fs.writeFileSync(path.join(outDir, `he-${lang}.csv`), "\uFEFF" + csv, "utf8");

// ---------- XLIFF 1.2 ----------
const x = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xlf = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
  <file original="authority-bulletin" source-language="he" target-language="${lang}" datatype="plaintext">
    <header><note>Road-safety trends bulletin for local authorities. Source: Hebrew. Each unit is a fragment of a sentence; numbers and names are inserted around it by the software. See the context note. The target holds the current draft for review.</note></header>
    <body>
${units.map((u) => `      <trans-unit id="${u.id}">
        <source xml:lang="he">${x(u.he)}</source>
        <target xml:lang="${lang}"${u.draft ? ' state="needs-review-translation"' : ' state="new"'}>${x(u.draft)}</target>
        <note from="developer">${x([u.section, u.context].filter(Boolean).join(" | "))}</note>
      </trans-unit>`).join("\n")}
    </body>
  </file>
</xliff>
`;
fs.writeFileSync(path.join(outDir, `he-${lang}.xlf`), xlf, "utf8");
console.log(`${units.length} units → translation/he-${lang}.csv and he-${lang}.xlf (${units.filter((u) => u.draft).length} with a current draft)`);
