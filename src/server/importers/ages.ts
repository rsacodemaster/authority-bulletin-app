// CBS "population by settlement, statistical area and single year of age" (אוכלוסייה לפי יישוב, אזור סטטיסטי וגיל בודד).
// Stored in the unified age bands of the bulletin (incl. 65–74 and 75+), per settlement and statistical area.
import ExcelJS from "exceljs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { AGE_BANDS } from "../insights.ts";

const v = (x: unknown): unknown => (x && typeof x === "object" && "result" in (x as object) ? (x as { result: unknown }).result : x);

export async function importAges(file: string, filename: string): Promise<ImportResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets.find((w) => { for (let r = 1; r <= 15; r++) if ((w.getRow(r).values as unknown[]).some((c) => v(c) === "סמל יישוב")) return true; return false; });
  if (!ws) throw new Error("לא נמצא גיליון עם העמודה 'סמל יישוב'. נדרש קובץ הלמ״ס 'אוכלוסייה לפי יישוב, אזור סטטיסטי וגיל בודד'.");
  let hr = 0; let header: unknown[] = [];
  for (let r = 1; r <= 15; r++) { const vals = (ws.getRow(r).values as unknown[]).map(v); if (vals.includes("סמל יישוב")) { hr = r; header = vals; break; } }
  const ci = { code: header.indexOf("סמל יישוב"), sa: header.findIndex((h) => h === 'א"ס' || h === "א״ס" || h === "אזור סטטיסטי") };
  const ageCols = header.map((h, i) => ({ h, i })).filter(({ h }) => typeof h === "number" || h === "75+").map(({ h, i }) => ({ age: h === "75+" ? 75 : Number(h), i }));
  if (ci.code < 0 || ageCols.length < 70) throw new Error("לא זוהו עמודות הגיל הבודד (0, 1, 2, …, 75+).");
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS pop_bands; CREATE TABLE pop_bands (locality INTEGER, sa TEXT, total REAL, ${AGE_BANDS.map((_, i) => `b${i} REAL`).join(", ")});`);
    const ins = db.prepare(`INSERT INTO pop_bands VALUES (?,?,?,${AGE_BANDS.map(() => "?").join(",")})`);
    let n = 0;
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const row = (ws.getRow(r).values as unknown[]).map(v);
      const code = Number(row[ci.code]);
      if (!Number.isFinite(code) || !code) continue;
      const bands = AGE_BANDS.map(([lo, hi]) => ageCols.filter((c) => c.age >= lo && c.age <= hi).reduce((s, c) => s + (Number(row[c.i]) || 0), 0));
      ins.run(code, ci.sa >= 0 ? String(row[ci.sa] ?? "סה\"כ").trim() : 'סה"כ', bands.reduce((s, b) => s + b, 0), ...bands);
      n++;
    }
    db.exec("CREATE INDEX idx_pop_bands ON pop_bands(locality, sa)");
    db.exec("COMMIT");
    const yr = filename.match(/20\d\d/)?.[0] ?? "";
    recordSource("ages", filename, n, `${n.toLocaleString("he-IL")} שורות (יישוב / אזור סטטיסטי)${yr ? ` · סוף ${yr}` : ""}`);
    return { rows: n };
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}
