// Optional: population by locality and year (e.g. extracted from the CBS settlements file).
// CSV with columns: locality symbol, year, population. Used for per-10,000 rates; without it the
// report falls back to the authorities file's single (latest) population figure.
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { findHeader, readCsv, toNum } from "./csvutil.ts";

export async function importPopulation(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const iLoc = findHeader(header, /סמל|קוד|locality|code/i);
  const iYear = findHeader(header, /שנה|year/i);
  const iPop = findHeader(header, /אוכלוסי|population|pop/i);
  if (iLoc < 0 || iYear < 0 || iPop < 0) throw new Error("נדרשות עמודות: סמל יישוב/רשות, שנה, אוכלוסייה");
  db.exec("BEGIN");
  try {
    db.exec("DROP TABLE IF EXISTS population_by_year; CREATE TABLE population_by_year (locality INTEGER, year INTEGER, population REAL, PRIMARY KEY(locality, year));");
    const ins = db.prepare("INSERT OR REPLACE INTO population_by_year VALUES (?,?,?)");
    let n = 0;
    for (const r of rows) {
      const a = toNum(r[iLoc]), b = toNum(r[iYear]), c = toNum(r[iPop]);
      if (a === null || b === null || c === null) continue;
      ins.run(a, b, c);
      n++;
    }
    db.exec("COMMIT");
    recordSource("population", filename, n);
    return { rows: n };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
