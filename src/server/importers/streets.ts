// CBS streets list (street name by locality symbol + street code). Header names are matched loosely
// because the CBS file has shipped with both Hebrew and English headers.
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { findHeader, readCsv, toNum } from "./csvutil.ts";

export async function importStreets(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const iLoc = findHeader(header, /סמל[_ ]?יישוב|סמל[_ ]?ישוב|semel[_ ]?yishuv|city[_ ]?code|locality/i);
  const iCode = findHeader(header, /סמל[_ ]?רחוב|קוד[_ ]?רחוב|semel[_ ]?rehov|street[_ ]?code/i);
  const iName = findHeader(header, /שם[_ ]?רחוב|shem[_ ]?rehov|street[_ ]?name/i);
  if (iLoc < 0 || iCode < 0 || iName < 0)
    throw new Error(`לא זוהו עמודות סמל יישוב / סמל רחוב / שם רחוב. עמודות בקובץ: ${header.join(", ")}`);
  db.exec("BEGIN");
  try {
    db.exec("DROP TABLE IF EXISTS streets; CREATE TABLE streets (locality INTEGER, street_code INTEGER, name TEXT);");
    const ins = db.prepare("INSERT INTO streets VALUES (?,?,?)");
    let n = 0;
    for (const r of rows) {
      const loc = toNum(r[iLoc]), code = toNum(r[iCode]), name = (r[iName] ?? "").trim();
      if (loc === null || code === null || !name) continue;
      ins.run(loc, code, name);
      n++;
    }
    db.exec("CREATE INDEX idx_streets ON streets(locality, street_code)");
    db.exec("COMMIT");
    recordSource("streets", filename, n);
    return { rows: n };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
