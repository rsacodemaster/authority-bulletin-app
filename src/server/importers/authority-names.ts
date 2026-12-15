// Names of the 257 authorities in English, Arabic and Russian (CSV: authority_code,name_he,name_en,name_ar,name_ru,confidence,note).
// Used to localise authority names inside the translated bulletin and presentation.
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv } from "./csvutil.ts";

export async function importAuthorityNames(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const need = ["authority_code", "name_he", "name_en", "name_ar", "name_ru", "confidence", "note"];
  const ix = need.map((n) => header.indexOf(n));
  if (ix.some((i) => i < 0)) throw new Error("נדרשות עמודות: " + need.join(", "));
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS authority_names;
      CREATE TABLE authority_names (authority_code INTEGER PRIMARY KEY, name_he TEXT, name_en TEXT, name_ar TEXT, name_ru TEXT, confidence TEXT, note TEXT)`);
    const ins = db.prepare("INSERT INTO authority_names VALUES (?,?,?,?,?,?,?)");
    let n = 0;
    for (const r of rows) {
      const g = (i: number) => (r[ix[i]!] ?? "").trim();
      const code = Number(g(0));
      if (!Number.isFinite(code) || !g(1)) continue;
      ins.run(code, g(1), g(2), g(3), g(4), g(5), g(6));
      n++;
    }
    db.exec("COMMIT");
    recordSource("authority_names", filename, n);
    return { rows: n };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
