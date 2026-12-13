// CBS settlements file ("bycode", קובץ יישובים): one row per settlement with its local authority.
// Used to assemble regional councils from their settlements (accidents are coded by settlement), for settlement
// names and populations in the regional-council matrix, and to link traffic zones to regional councils.
import ExcelJS from "exceljs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";

const val = (v: unknown): unknown => (v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v);
const num = (v: unknown): number | null => { v = val(v); if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: unknown): string => String(val(v) ?? "").trim();

export async function importLocalities(file: string, filename: string): Promise<ImportResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("הקובץ ריק.");
  let headerRow = 0;
  const idx: Record<string, number> = {};
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const vals = (ws.getRow(r).values as unknown[]).map((v) => str(v));
    if (vals.some((v) => v === "סמל יישוב")) { headerRow = r; vals.forEach((h, i) => (idx[h] = i)); break; }
  }
  const find = (re: RegExp) => { const k = Object.keys(idx).find((h) => re.test(h)); return k === undefined ? -1 : idx[k]!; };
  const c = {
    code: find(/^סמל יישוב$/), name: find(/^שם יישוב$/), auth: find(/^סמל רשות מקומית$/), authName: find(/^שם רשות מקומית$/),
    status: find(/^סמל מעמד מונ?ציפאלי$/), statusName: find(/^שם מעמד מונ?ציפאלי$/), pop: find(/^סך הכל אוכלוסייה/), form: find(/^צורת יישוב שוטפת$/),
    coord: find(/^קואורדינטות$/), jews: find(/^יהודים ואחרים$/), arabs: find(/^ערבים$/),
  };
  if (!headerRow || c.code < 0 || c.auth < 0 || c.pop < 0)
    throw new Error("לא זוהו העמודות 'סמל יישוב', 'סמל רשות מקומית' ו'סך הכל אוכלוסייה'. נדרש קובץ היישובים של הלמ״ס (bycode).");
  const popYear = Object.keys(idx).find((h) => /^סך הכל אוכלוסייה/.test(h))?.match(/\d{4}/)?.[0] ?? "";
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS localities; CREATE TABLE localities (code INTEGER PRIMARY KEY, name TEXT, auth_code INTEGER, auth_name TEXT,
      status INTEGER, status_name TEXT, pop REAL, jews REAL, arabs REAL, form INTEGER, x REAL, y REAL);`);
    const ins = db.prepare("INSERT OR REPLACE INTO localities VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    let n = 0;
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r).values as unknown[];
      const code = num(row[c.code]);
      if (code === null) continue;
      const coord = str(row[c.coord]).replace(/\D/g, "");
      const x = coord.length === 12 ? Number(coord.slice(0, 6)) : null, y = coord.length === 12 ? Number(coord.slice(6)) : null;
      ins.run(code, str(row[c.name]), num(row[c.auth]), c.authName >= 0 ? str(row[c.authName]) : null, c.status >= 0 ? num(row[c.status]) : null,
        c.statusName >= 0 ? str(row[c.statusName]) : null, num(row[c.pop]) ?? 0, c.jews >= 0 ? num(row[c.jews]) : null, c.arabs >= 0 ? num(row[c.arabs]) : null,
        c.form >= 0 ? num(row[c.form]) : null, x, y);
      n++;
    }
    db.exec("CREATE INDEX idx_loc_auth ON localities(auth_code)");
    db.exec("COMMIT");
    const detail = `${n.toLocaleString("he-IL")} יישובים${popYear ? ` · אוכלוסייה ${popYear}` : ""}`;
    recordSource("localities", filename, n, detail);
    return { rows: n, detail };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
