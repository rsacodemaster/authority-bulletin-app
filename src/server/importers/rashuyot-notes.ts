// Methodology sheets of the RASHUYOT_PR workbook, exported to CSV (kind, key, name_he, name_en, category, text, value):
//   group     one row per comparison group (Hebrew and English name, authority category)
//   method    classification rules
//   source    data sources
//   exception municipal changes 2021-2025 that break the population series (shown as footnotes on the comparison pages)
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv, toNum } from "./csvutil.ts";

export async function importAuthorityNotes(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const need = ["kind", "key", "name_he", "name_en", "category", "text", "value"];
  const ix = need.map((n) => header.indexOf(n));
  if (ix.some((i) => i < 0)) throw new Error("נדרשות עמודות: " + need.join(", "));
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS authority_notes;
      CREATE TABLE authority_notes (kind TEXT, key INTEGER, name_he TEXT, name_en TEXT, category TEXT, text TEXT, value REAL);
      CREATE INDEX idx_an_kind ON authority_notes(kind, key);`);
    const ins = db.prepare("INSERT INTO authority_notes VALUES (?,?,?,?,?,?,?)");
    let n = 0;
    for (const r of rows) {
      const g = (i: number) => (r[ix[i]!] ?? "").trim();
      if (!g(0)) continue;
      ins.run(g(0), toNum(g(1)), g(2), g(3), g(4), g(5), toNum(g(6)));
      n++;
    }
    // English names of the comparison groups also go on the groups table
    db.exec(`ALTER TABLE authority_groups ADD COLUMN name_en TEXT; ALTER TABLE authority_groups ADD COLUMN category TEXT;
      UPDATE authority_groups SET name_en=(SELECT name_en FROM authority_notes WHERE kind='group' AND key=group_code), category=(SELECT category FROM authority_notes WHERE kind='group' AND key=group_code)`);
    db.exec("COMMIT");
    recordSource("authority_notes", filename, n);
    return { rows: n };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
