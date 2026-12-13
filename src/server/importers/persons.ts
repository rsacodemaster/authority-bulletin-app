// Person-level files (one row per person), linked to the accident table:
//   injured  – קובץ נפגעים: age, injury severity, place of residence, casualty type
//   involved – קובץ מעורבים: involvement type (driver …), age, vehicle type
// The exact export layout of these files is not fixed yet, so columns are matched by name (English field names of the
// RSA/Police tables or the Hebrew/CBS PUF names). The import report lists which column was used for each field.
import { parse } from "csv-parse";
import ExcelJS from "exceljs";
import fs from "node:fs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";

type Field = { key: string; required: boolean; patterns: RegExp[]; label: string };
const ACC: Field = { key: "acc", required: true, label: "מזהה תאונה", patterns: [/^cbs_accident_id$/i, /^pk_teuna_fikt$/i, /^accident_id$/i, /^מספר.?תאונה/, /accident.?id/i] };
const AGE: Field = { key: "age", required: true, label: "גיל / קבוצת גיל", patterns: [/^age$/i, /^גיל$/, /age.?group/i, /^kvuzat_gil$/i, /^KVUZA_GIL$/i, /קבוצת.?גיל/, /age/i] };
const INJURED_FIELDS: Field[] = [
  ACC, AGE,
  { key: "sev", required: true, label: "חומרת פגיעה", patterns: [/injur(y|ed).?severity/i, /^humrat_pgia$/i, /חומרת.?פגיעה/, /severity/i] },
  { key: "res", required: false, label: "יישוב מגורים", patterns: [/residen/i, /^semel_yishuv_megurim$/i, /יישוב.?מגורים|ישוב.?מגורים/, /home.?locality/i] },
  { key: "type", required: false, label: "סוג נפגע", patterns: [/injured.?type/i, /^sug_nifga/i, /סוג.?נפגע/, /casualty.?type/i] },
  { key: "sex", required: false, label: "מין", patterns: [/^sex$/i, /gender/i, /^min$/i, /^מין$/] },
];
const INVOLVED_FIELDS: Field[] = [
  ACC, AGE,
  { key: "itype", required: true, label: "סוג מעורב", patterns: [/involve.?type/i, /^sug_meorav$/i, /סוג.?מעורב/, /involved.?type/i] },
  { key: "veh", required: false, label: "סוג רכב", patterns: [/vehicle.?type/i, /^sug_rehev/i, /סוג.?רכב/] },
  { key: "lic", required: false, label: "ותק רישיון", patterns: [/licen[cs]e/i, /ותק/, /vetek/i] },
];

/** CBS age-group code (table 92) -> lower bound of the group; plain ages pass through. */
export function ageFrom(v: number | null, isGroupCode: boolean): number | null {
  if (v === null || v < 0 || v >= 99 && isGroupCode) return null;
  if (!isGroupCode) return v <= 120 ? v : null;
  const lower = [null, 0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85] as (number | null)[];
  return lower[v] ?? null;
}
/** Injury severity normalised to 1 killed / 2 severe / 3 light (accepts 1-3 and the 811-813 style codes). */
const sevOf = (v: number | null) => (v === null ? null : v >= 811 && v <= 813 ? v - 810 : v >= 1 && v <= 3 ? v : null);

export async function readRows(file: string, filename: string, onHeader: (h: string[]) => void, onRow: (get: (i: number) => unknown) => void) {
  if (/\.csv$/i.test(filename)) {
    let header = true;
    for await (const rec of fs.createReadStream(file).pipe(parse({ bom: true, relax_column_count: true })) as AsyncIterable<string[]>) {
      if (header) { onHeader(rec.map((h) => h.trim())); header = false; continue; }
      onRow((i) => rec[i]);
    }
    return;
  }
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, { sharedStrings: "cache", styles: "ignore", hyperlinks: "ignore", worksheets: "emit" });
  let done = false;
  for await (const ws of reader) {
    if (done) continue;
    let header = true;
    for await (const row of ws) {
      const vals = (row.values as unknown[]).slice(1);
      if (header) { onHeader(vals.map((v) => String(v ?? "").trim())); header = false; continue; }
      onRow((i) => { const v = vals[i]; return v && typeof v === "object" && "result" in (v as object) ? (v as { result: unknown }).result : v; });
    }
    done = true;
  }
}

const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "" || v === "NULL") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };

function mapHeader(header: string[], fields: Field[]) {
  const m: Record<string, number> = {};
  for (const f of fields) for (const p of f.patterns) { const i = header.findIndex((h) => p.test(h)); if (i >= 0) { m[f.key] = i; break; } }
  const missing = fields.filter((f) => f.required && m[f.key] === undefined);
  if (missing.length) throw new Error(`לא זוהו העמודות: ${missing.map((f) => f.label).join(", ")}. עמודות בקובץ: ${header.join(", ")}`);
  return m;
}
const mapping = (header: string[], fields: Field[], m: Record<string, number>) =>
  fields.filter((f) => m[f.key] !== undefined).map((f) => `${f.label} ← ${header[m[f.key]!]}`).join(" · ");

export async function importInjured(file: string, filename: string): Promise<ImportResult> {
  let m: Record<string, number> = {}, header: string[] = [], groupAge = false, cnt = 0;
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS injured; CREATE TABLE injured (acc INTEGER, age INTEGER, sev INTEGER, res INTEGER, type INTEGER, sex INTEGER);`);
    const ins = db.prepare("INSERT INTO injured VALUES (?,?,?,?,?,?)");
    await readRows(file, filename, (h) => { header = h; m = mapHeader(h, INJURED_FIELDS); groupAge = /group|קבוצת|kvuz/i.test(h[m.age!]!); }, (get) => {
      const acc = n(get(m.acc!)); if (acc === null) return;
      ins.run(acc, ageFrom(n(get(m.age!)), groupAge), sevOf(n(get(m.sev!))), m.res !== undefined ? n(get(m.res)) : null,
        m.type !== undefined ? n(get(m.type)) : null, m.sex !== undefined ? n(get(m.sex)) : null);
      cnt++;
    });
    if (!cnt) throw new Error("לא נמצאו שורות נפגעים.");
    db.exec("CREATE INDEX idx_inj_acc ON injured(acc)");
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  const detail = `${cnt.toLocaleString("he-IL")} נפגעים · ${mapping(header, INJURED_FIELDS, m)}`;
  recordSource("injured", filename, cnt, detail);
  return { rows: cnt, detail };
}

export async function importInvolved(file: string, filename: string): Promise<ImportResult> {
  let m: Record<string, number> = {}, header: string[] = [], groupAge = false, cnt = 0;
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS involved; CREATE TABLE involved (acc INTEGER, age INTEGER, itype INTEGER, veh INTEGER, lic REAL);`);
    const ins = db.prepare("INSERT INTO involved VALUES (?,?,?,?,?)");
    await readRows(file, filename, (h) => { header = h; m = mapHeader(h, INVOLVED_FIELDS); groupAge = /group|קבוצת|kvuz/i.test(h[m.age!]!); }, (get) => {
      const acc = n(get(m.acc!)); if (acc === null) return;
      ins.run(acc, ageFrom(n(get(m.age!)), groupAge), n(get(m.itype!)), m.veh !== undefined ? n(get(m.veh)) : null, m.lic !== undefined ? n(get(m.lic)) : null);
      cnt++;
    });
    if (!cnt) throw new Error("לא נמצאו שורות מעורבים.");
    db.exec("CREATE INDEX idx_inv_acc ON involved(acc)");
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  const detail = `${cnt.toLocaleString("he-IL")} מעורבים · ${mapping(header, INVOLVED_FIELDS, m)}`;
  recordSource("involved", filename, cnt, detail);
  return { rows: cnt, detail };
}
