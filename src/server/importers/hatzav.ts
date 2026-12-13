// Ministry of Transport "חצב" accidents-by-municipal-area layer (accid_muni.csv, data.gov.il).
import { db, ident, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv, toNum } from "./csvutil.ts";

const REQUIRED = ["MUNICODE", "DEAD", "SEVER_INJ", "INJ65_", "INJ0_19", "ELECTRIC_INJ", "PEDESTRINJ", "MOTORCYCLE", "TRUCK", "YEARMONTH"];
const TEXT = new Set(["MUNICIPAL", "CITY", "MUNITYPE", "DISTRICT"]);

export async function importHatzav(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`חסרות עמודות בקובץ חצב: ${missing.join(", ")}`);
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS hatzav; CREATE TABLE hatzav (${header.map((h) => `${ident(h)} ${TEXT.has(h) ? "TEXT" : "REAL"}`).join(", ")});`);
    const ins = db.prepare(`INSERT INTO hatzav VALUES (${header.map(() => "?").join(",")})`);
    for (const r of rows) ins.run(...header.map((h, i) => (TEXT.has(h) ? (r[i] ?? null) : toNum(r[i]))));
    db.exec("CREATE INDEX idx_hatzav_code ON hatzav(MUNICODE)");
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const ym = (db.prepare("SELECT MAX(YEARMONTH) m FROM hatzav").get() as { m: number }).m;
  const detail = `עדכון ${String(ym).slice(4)}/${String(ym).slice(0, 4)}`;
  recordSource("hatzav", filename, rows.length, detail);
  return { rows: rows.length, detail };
}
