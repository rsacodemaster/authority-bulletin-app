// "Superfile" (RSA, Nov 2026): one row per person involved in an urban road accident, 2021–2025, already decoded
// (Hebrew labels, not codes) with person attributes and the attributes of the accident they were in.
// Imported into `sf_persons`; the older `injured` / `involved` tables are filled from it so every section that
// used them keeps working. The analysis (superfile.ts) works on the file's own locality code, so nothing has to be
// linked to the accident table (the file's accident number is a fictitious id and its coordinates are jittered by a
// few metres, so a join would be unreliable; the accident table now also stores Accident_GK for a future exact join).
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readRows } from "./persons.ts";

interface Col { key: string; label: RegExp; required?: boolean; num?: boolean }
const COLS: Col[] = [
  { key: "pid", label: /^מספר סידורי למעורב$/, num: true },
  { key: "acc", label: /^מספר תאונה$/, required: true, num: true },
  { key: "year", label: /^שנת תאונה$/, required: true, num: true },
  { key: "month", label: /^חודש תאונה$/ },
  { key: "weekday", label: /^יום בשבוע$/ },
  { key: "hour", label: /^שעת תאונה$/ },
  { key: "loc", label: /^סמל ישוב תאונה$/, required: true, num: true },
  { key: "loc_name", label: /^שם ישוב תאונה$/ },
  { key: "res", label: /^סמל ישוב מגורים$/, num: true },
  { key: "res_name", label: /^שם ישוב מגורים$/ },
  { key: "acc_sev", label: /^חומרת תאונה$/, required: true },
  { key: "inj_sev", label: /^חומרת פגיעה$/, required: true },
  { key: "road_user", label: /^משתמש דרך$/, required: true },
  { key: "inv_type", label: /^סוג מעורב$/ },
  { key: "weight", label: /^משקל רכב$/ },
  { key: "ped_place", label: /^מקום חצית הולך רגל$/ },
  { key: "ped_way", label: /^אופן חצית הולך רגל$/ },
  { key: "sector", label: /^חברה$/ },
  { key: "age_group", label: /^קבוצת גיל$/ },
  { key: "gender", label: /^מגדר$/ },
  { key: "young", label: /^האם נהג צעיר\?$/ },
  { key: "newdrv", label: /^האם נהג חדש\?$/ },
  { key: "acc_type", label: /^סוג תאונה$/ },
  { key: "day_night", label: /^יום\/לילה$/ },
  { key: "at_junction", label: /^האם בצומת\?$/ },
  { key: "junction", label: /^שם צומת$/ },
  { key: "control", label: /^בקרה בצומת$/ },
  { key: "street1", label: /^רחוב 1$/ },
  { key: "street2", label: /^רחוב 2$/ },
  { key: "x", label: /^קואורדינטת x$/i, num: true },
  { key: "y", label: /^קואורדינטת y$/i, num: true },
  { key: "anchor", label: /^עיגון$/ },
  { key: "light", label: /^תאורה$/ },
  { key: "multi_road", label: /^מאפייני דרך רב-מסלולית$/ },
  { key: "single_road", label: /^מאפייני דרך חד-מסלולית$/ },
  { key: "road_cond", label: /^מאפייני דרך$/ },
  { key: "infra", label: /^סוג תשתית$/ },
];

export const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

const txt = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && "result" in (v as object)) v = (v as { result: unknown }).result;
  const s = String(v).trim();
  return s === "" || s.toUpperCase() === "NULL" ? null : s;
};
const num = (v: unknown): number | null => { const s = txt(v); if (s === null) return null; const x = Number(s); return Number.isFinite(x) ? x : null; };

/** Month number from the Hebrew month name. Tolerant: the 2021–2025 file has two corrupted characters in "אוקטובר", so only the
 *  Hebrew letters are compared, and when there is no exact match the last four letters decide ("טובר" -> October). */
export function monthOf(name: string | null): number | null {
  if (!name) return null;
  const c = name.replace(/[^א-ת]/g, "");
  let i = MONTHS.indexOf(c);
  if (i < 0 && c.length >= 4) i = MONTHS.findIndex((m) => m.endsWith(c.slice(-4)));
  return i >= 0 ? i + 1 : null;
}

/** "25-29" -> 25, "85+" -> 85, "0-4" -> 0; anything else -> null. */
export const ageLo = (g: string | null): number | null => { const m = g ? /^(\d+)/.exec(g) : null; return m ? Number(m[1]) : null; };

export async function importSuperfile(file: string, filename: string): Promise<ImportResult> {
  let idx: Record<string, number> = {};
  let cnt = 0;
  const unmapped: string[] = [];
  db.exec("BEGIN");
  try {
    const defs = COLS.map((c) => `${c.key} ${c.num ? "INTEGER" : "TEXT"}`).join(", ");
    db.exec(`DROP TABLE IF EXISTS sf_persons; CREATE TABLE sf_persons (${defs}, month_n INTEGER, hour_lo INTEGER, age_lo INTEGER);`);
    const keys = COLS.map((c) => c.key);
    const ins = db.prepare(`INSERT INTO sf_persons (${keys.join(",")}, month_n, hour_lo, age_lo) VALUES (${[...keys, "m", "h", "a"].map(() => "?").join(",")})`);
    await readRows(file, filename, (header) => {
      idx = {};
      for (const c of COLS) { const i = header.findIndex((h) => c.label.test(h.trim())); if (i >= 0) idx[c.key] = i; else if (c.required) unmapped.push(String(c.label)); }
      if (unmapped.length) throw new Error(`לא זוהו עמודות חובה בקובץ העל: ${unmapped.join(", ")}. ודאו שזה ה-Superfile (גיליון Superfile).`);
    }, (get) => {
      const vals = COLS.map((c) => { const i = idx[c.key]; const v = i === undefined ? null : get(i); return c.num ? num(v) : txt(v); });
      const rec = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
      const m = monthOf(rec.month as string | null) ?? 0;
      const h = /^(\d{1,2}):/.exec(String(rec.hour ?? ""));
      ins.run(...vals, m || null, h ? Number(h[1]) : null, ageLo(rec.age_group as string | null));
      cnt++;
    });
    if (!cnt) throw new Error("לא נמצאו שורות בקובץ.");
    db.exec(`CREATE INDEX idx_sf_acc ON sf_persons(acc); CREATE INDEX idx_sf_loc ON sf_persons(loc, year);`);
    // legacy person tables, so earlier sections (residents, ages, young drivers) read the same data
    db.exec(`DROP TABLE IF EXISTS injured; DROP TABLE IF EXISTS involved;
      CREATE TABLE injured (acc INTEGER, age INTEGER, sev INTEGER, res INTEGER, type INTEGER, sex INTEGER);
      CREATE TABLE involved (acc INTEGER, age INTEGER, itype INTEGER, veh INTEGER, lic REAL);
      INSERT INTO injured SELECT acc, age_lo,
          CASE WHEN inj_sev LIKE '%הרוג%' THEN 1 WHEN inj_sev LIKE '%קשה%' THEN 2 WHEN inj_sev LIKE '%בינוני%' OR inj_sev LIKE '%קל%' THEN 3 END,
          CASE WHEN res > 0 THEN res END, NULL, CASE gender WHEN 'זכר' THEN 1 WHEN 'נקבה' THEN 2 END
        FROM sf_persons WHERE inj_sev LIKE '%הרוג%' OR inj_sev LIKE '%פצוע%';
      INSERT INTO involved SELECT acc, age_lo, CASE WHEN inv_type = 'נהג' THEN 1 ELSE 2 END, NULL, NULL FROM sf_persons;
      CREATE INDEX idx_inj_acc ON injured(acc); CREATE INDEX idx_inv_acc ON involved(acc);`);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  const accs = (db.prepare("SELECT COUNT(DISTINCT acc) c FROM sf_persons").get() as { c: number }).c;
  const detail = `${cnt.toLocaleString("he-IL")} מעורבים ב־${accs.toLocaleString("he-IL")} תאונות`;
  recordSource("superfile", filename, cnt, detail);
  recordSource("injured", `${filename} (נגזר מקובץ העל)`, cnt, "נפגעים מתוך Superfile");
  recordSource("involved", `${filename} (נגזר מקובץ העל)`, cnt, "מעורבים מתוך Superfile");
  return { rows: cnt, detail };
}
