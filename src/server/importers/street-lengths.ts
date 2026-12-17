// Street-length file (streets_by_code_for_city_sum.xlsx, sheet "Streets", prepared by the Ralbad GIS team on the Mapa street layer):
// one row per street with its estimated length in metres (a divided road is counted once).
//   street_lengths  (city, street) -> length_m. Rows with the same (city, street) key but different names are summed.
// Used for street lengths and the "accidents per 1,000 m" hotspots; speed/lanes/road kind still come from the GIS layer.
import ExcelJS from "exceljs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";

const val = (v: unknown): unknown => (v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v);
const str = (v: unknown): string => String(val(v) ?? "").trim();
const int = (v: unknown): number | null => { const s = str(v); if (!/^-?\d+(\.0+)?$/.test(s)) return null; return parseInt(s, 10); };

export async function importStreetLengths(file: string, filename: string): Promise<ImportResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet("Streets") ?? wb.worksheets[0];
  if (!ws) throw new Error("הקובץ ריק.");
  const idx = new Map<string, number>();
  (ws.getRow(1).values as unknown[]).forEach((v, i) => { const h = str(v).toLowerCase(); if (h) idx.set(h, i); });
  const col = (name: string) => idx.get(name) ?? -1;
  const c = { city: col("city_code"), street: col("street_code"), name: col("street_name"), len: col("estimated_length_m") };
  if (c.city < 0 || c.street < 0 || c.len < 0)
    throw new Error("לא זוהו העמודות city_code, street_code ו־estimated_length_m. נדרש קובץ אורכי הרחובות (streets_by_code_for_city_sum.xlsx).");

  const acc = new Map<string, { city: number; street: number; name: string; len: number; n: number }>();
  let rows = 0, skipped = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r).values as unknown[];
    const city = int(row[c.city]), street = int(row[c.street]), lenRaw = str(row[c.len]), len = lenRaw === "" ? NaN : Number(lenRaw);
    if (city === null && street === null && !str(row[c.len])) continue; // empty row
    rows++;
    if (city === null || street === null || !(len >= 0) || !Number.isFinite(len)) { skipped++; continue; }
    const k = `${city}/${street}`, name = c.name >= 0 ? str(row[c.name]) : "";
    const e = acc.get(k);
    if (e) { e.len += len; e.n++; if (name && !e.name.split(" | ").includes(name)) e.name += " | " + name; }
    else acc.set(k, { city, street, name, len, n: 1 });
  }
  if (!acc.size) throw new Error("לא נמצאו שורות תקינות בקובץ אורכי הרחובות.");

  let committed = false;
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS street_lengths;
      CREATE TABLE street_lengths (city INTEGER, street INTEGER, name TEXT, length_m REAL, PRIMARY KEY (city, street));`);
    const ins = db.prepare("INSERT INTO street_lengths VALUES (?,?,?,?)");
    let merged = 0;
    const cities = new Set<number>();
    for (const e of acc.values()) { ins.run(e.city, e.street, e.name, e.len); if (e.n > 1) merged++; cities.add(e.city); }
    db.exec("COMMIT");
    committed = true;
    const total = [...acc.values()].reduce((t, e) => t + e.len, 0);
    const detail = `${acc.size.toLocaleString("he-IL")} רחובות · ${cities.size.toLocaleString("he-IL")} יישובים · ${Math.round(total / 1000).toLocaleString("he-IL")} ק״מ · ${merged} מפתחות כפולים אוחדו (סכום האורכים)${skipped ? ` · ${skipped} שורות דולגו` : ""}`;
    recordSource("street_lengths", filename, acc.size, detail);
    return { rows: acc.size, detail };
  } catch (e) {
    if (!committed) db.exec("ROLLBACK");
    throw e;
  }
}
