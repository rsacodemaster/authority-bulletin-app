// Converts the Superfile (xlsx) into a standalone, indexed SQLite database that can be queried directly.
// Usage: npm run superfile:db -- "<Superfile.xlsx>" ["<output.sqlite>"]
//
// persons      one row per person involved in an urban road accident, the original Hebrew column names of the workbook
//              (+ four helper columns: חודש_מספר, גיל_מ, שעה_מ, הרוג_או_פצוע_קשה)
// persons_en   the same rows with short English column names (view)
// accidents    one row per accident (view over persons)
// dictionary   the "מילון" sheet: field name and meaning
// columns      Hebrew name, English name and meaning of every column of persons
// info         source file, row counts, notes on the conversion
import ExcelJS from "exceljs";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const [srcArg, outArg] = process.argv.slice(2);
if (!srcArg) { console.error('usage: npm run superfile:db -- "<Superfile.xlsx>" ["<output.sqlite>"]'); process.exit(1); }
const src = path.resolve(srcArg);
const out = path.resolve(outArg ?? path.join(path.dirname(src), `${path.basename(src, path.extname(src))}.sqlite`));

/** [Hebrew column name in the workbook, English name, SQLite type]. */
const COLS: [string, string, "INTEGER" | "TEXT"][] = [
  ["מספר סידורי למעורב", "person_id", "INTEGER"], ["מספר תאונה", "accident_id", "INTEGER"], ["שנת תאונה", "year", "INTEGER"], ["חודש תאונה", "month_name", "TEXT"],
  ["יום בשבוע", "weekday", "TEXT"], ["שעת תאונה", "time_slot", "TEXT"], ["סמל ישוב תאונה", "accident_locality_code", "INTEGER"], ["שם ישוב תאונה", "accident_locality", "TEXT"],
  ["סמל ישוב מגורים", "residence_locality_code", "INTEGER"], ["שם ישוב מגורים", "residence_locality", "TEXT"], ["חומרת תאונה", "accident_severity", "TEXT"],
  ["חומרת פגיעה", "injury_severity", "TEXT"], ["משתמש דרך", "road_user", "TEXT"], ["סוג מעורב", "involvement_type", "TEXT"], ["משקל רכב", "vehicle_weight", "TEXT"],
  ["מקום חצית הולך רגל", "ped_crossing_place", "TEXT"], ["אופן חצית הולך רגל", "ped_crossing_manner", "TEXT"], ["חברה", "sector", "TEXT"], ["קבוצת גיל", "age_group", "TEXT"],
  ["מגדר", "gender", "TEXT"], ["האם נהג צעיר?", "young_driver", "TEXT"], ["האם נהג חדש?", "new_driver", "TEXT"], ["סוג תאונה", "accident_type", "TEXT"],
  ["יום/לילה", "day_night", "TEXT"], ["האם בצומת?", "at_junction", "TEXT"], ["שם צומת", "junction_name", "TEXT"], ["בקרה בצומת", "junction_control", "TEXT"],
  ["רחוב 1", "street1", "TEXT"], ["רחוב 2", "street2", "TEXT"], ["קואורדינטת x", "x", "INTEGER"], ["קואורדינטת y", "y", "INTEGER"], ["עיגון", "geocoding", "TEXT"],
  ["תאורה", "lighting", "TEXT"], ["מאפייני דרך רב-מסלולית", "multi_lane_road", "TEXT"], ["מאפייני דרך חד-מסלולית", "single_lane_road", "TEXT"],
  ["מאפייני דרך", "road_condition", "TEXT"], ["סוג תשתית", "infrastructure", "TEXT"],
];
const HELPERS: [string, string, "INTEGER", string][] = [
  ["חודש_מספר", "month_number", "INTEGER", "חודש התאונה כמספר 1–12 (שם החודש בקובץ המקורי משובש באוקטובר)"],
  ["גיל_מ", "age_from", "INTEGER", "הגיל התחתון בקבוצת הגיל (25-29 ← 25, 85+ ← 85); ריק כשהגיל לא ידוע"],
  ["שעה_מ", "hour_from", "INTEGER", "שעת ההתחלה של רבע השעה (00:15-00:29 ← 0)"],
  ["הרוג_או_פצוע_קשה", "killed_or_severe", "INTEGER", "1 אם חומרת הפגיעה היא ״הרוג״ או ״פצוע קשה״, אחרת 0"],
];
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

const cellText = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && "result" in (v as object)) v = (v as { result: unknown }).result;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  return s === "" || s.toUpperCase() === "NULL" ? null : s; // the literal text NULL (e.g. junction name outside junctions) becomes a real NULL
};
const monthNumber = (s: string | null) => {
  if (!s) return null;
  const c = s.replace(/[^א-ת]/g, "");
  let i = MONTHS.indexOf(c);
  if (i < 0 && c.length >= 4) i = MONTHS.findIndex((m) => m.endsWith(c.slice(-4)));
  return i >= 0 ? i + 1 : null;
};

if (fs.existsSync(out)) fs.rmSync(out);
const db = new DatabaseSync(out);
db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;");
db.exec(`CREATE TABLE persons (${[...COLS.map(([h, , t]) => `${q(h)} ${t}`), ...HELPERS.map(([h, , t]) => `${q(h)} ${t}`)].join(", ")});
  CREATE TABLE dictionary (שם_שדה TEXT, משמעות TEXT);`);
const ins = db.prepare(`INSERT INTO persons VALUES (${[...COLS, ...HELPERS].map(() => "?").join(",")})`);
const insDict = db.prepare("INSERT INTO dictionary VALUES (?,?)");

const reader = new ExcelJS.stream.xlsx.WorkbookReader(src, { sharedStrings: "cache", styles: "ignore", hyperlinks: "ignore", worksheets: "emit" });
let persons = 0, dictRows = 0, fixedMonths = 0;
db.exec("BEGIN");
for await (const ws of reader) {
  let header: string[] | null = null, idx: number[] = [], isDict = false;
  for await (const row of ws) {
    const vals = (row.values as unknown[]).slice(1);
    if (!header) {
      header = vals.map((v) => String(v ?? "").trim());
      isDict = header[0] === "שם שדה";
      if (!isDict) {
        idx = COLS.map(([h]) => header!.indexOf(h));
        const missing = COLS.filter((_, i) => idx[i]! < 0).map(([h]) => h);
        if (missing.length) throw new Error(`חסרות עמודות בגיליון ${missing.length > 3 ? "הנתונים" : ""}: ${missing.join(", ")}`);
      }
      continue;
    }
    if (isDict) { const a = cellText(vals[0]), b = cellText(vals[1]); if (a) { insDict.run(a, b); dictRows++; } continue; }
    const rec = COLS.map(([, , t], i) => { const v = cellText(vals[idx[i]!]); return t === "INTEGER" ? (v === null || !Number.isFinite(Number(v)) ? null : Number(v)) : v; });
    const mi = COLS.findIndex(([h]) => h === "חודש תאונה"), ai = COLS.findIndex(([h]) => h === "קבוצת גיל"), ti = COLS.findIndex(([h]) => h === "שעת תאונה"), si = COLS.findIndex(([h]) => h === "חומרת פגיעה");
    const month = monthNumber(rec[mi] as string | null);
    if (month && rec[mi] !== MONTHS[month - 1]) { rec[mi] = MONTHS[month - 1]!; fixedMonths++; } // repair the corrupted month name
    const ag = /^(\d+)/.exec(String(rec[ai] ?? "")), hr = /^(\d{1,2}):/.exec(String(rec[ti] ?? ""));
    const sev = String(rec[si] ?? "");
    ins.run(...(rec as (string | number | null)[]), month, ag ? Number(ag[1]) : null, hr ? Number(hr[1]) : null, sev === "הרוג" || sev === "פצוע קשה" ? 1 : 0);
    persons++;
  }
}
db.exec("COMMIT");
if (!persons) throw new Error("לא נמצאו שורות מעורבים בקובץ.");

// ---- helper tables and views ----
db.exec("CREATE TABLE columns (שם_עברי TEXT, שם_אנגלי TEXT, משמעות TEXT)");
const dict = new Map((db.prepare("SELECT שם_שדה a, משמעות b FROM dictionary").all() as { a: string; b: string }[]).map((r) => [r.a, r.b]));
const insCol = db.prepare("INSERT INTO columns VALUES (?,?,?)");
for (const [h, e] of COLS) insCol.run(h, e, dict.get(h) ?? null);
for (const [h, e, , m] of HELPERS) insCol.run(h, e, m);
db.exec(`CREATE VIEW persons_en AS SELECT ${[...COLS.map(([h, e]) => `${q(h)} AS ${e}`), ...HELPERS.map(([h, e]) => `${q(h)} AS ${e}`)].join(", ")} FROM persons;
  CREATE VIEW accidents AS SELECT accident_id, MIN(year) AS year, MIN(month_number) AS month_number, MIN(weekday) AS weekday, MIN(time_slot) AS time_slot,
    MIN(accident_locality_code) AS accident_locality_code, MIN(accident_locality) AS accident_locality, MIN(accident_severity) AS accident_severity, MIN(accident_type) AS accident_type,
    MIN(day_night) AS day_night, MIN(at_junction) AS at_junction, MIN(junction_name) AS junction_name, MIN(junction_control) AS junction_control, MIN(street1) AS street1, MIN(street2) AS street2,
    MIN(x) AS x, MIN(y) AS y, MIN(lighting) AS lighting, MIN(infrastructure) AS infrastructure, COUNT(*) AS persons, SUM(killed_or_severe) AS killed_or_severe,
    SUM(injury_severity = 'הרוג') AS killed FROM persons_en GROUP BY accident_id;`);

// ---- indexes on the columns that are filtered and grouped most ----
const IDX: string[][] = [
  ["מספר תאונה"], ["שנת תאונה"], ["סמל ישוב תאונה", "שנת תאונה"], ["סמל ישוב מגורים"], ["חומרת פגיעה"], ["חומרת תאונה"], ["משתמש דרך"], ["סוג מעורב"],
  ["קבוצת גיל"], ["גיל_מ"], ["מגדר"], ["חברה"], ["סוג תאונה"], ["חודש_מספר"], ["יום בשבוע"], ["שעה_מ"], ["יום/לילה"], ["האם בצומת?"], ["הרוג_או_פצוע_קשה", "סמל ישוב תאונה"],
  ["משתמש דרך", "חומרת פגיעה"], ["שם ישוב תאונה"], ["קואורדינטת x", "קואורדינטת y"],
];
IDX.forEach((cols, i) => db.exec(`CREATE INDEX idx_persons_${i + 1} ON persons(${cols.map(q).join(", ")})`));

const accidents = (db.prepare("SELECT COUNT(DISTINCT accident_id) c FROM persons_en").get() as { c: number }).c;
db.exec(`CREATE TABLE info (key TEXT, value TEXT);`);
const insInfo = db.prepare("INSERT INTO info VALUES (?,?)");
insInfo.run("מקור", path.basename(src));
insInfo.run("נוצר", new Date().toISOString());
insInfo.run("שורות (מעורבים)", String(persons));
insInfo.run("תאונות", String(accidents));
insInfo.run("הערה: NULL", "הטקסט NULL בקובץ המקורי (למשל שם צומת מחוץ לצומת) הומר ל־NULL אמיתי; ״לא ידוע״ ו״לא ידוע טכני״ נשארו כטקסט");
insInfo.run("הערה: חודש", `שם החודש ״אוקטובר״ משובש בקובץ המקורי; תוקן (${fixedMonths} שורות) ונוסף חודש_מספר`);
insInfo.run("הערה: מספר תאונה", "מספר פיקטיבי; שורה לכל מעורב. לספירת תאונות: COUNT(DISTINCT מספר תאונה) או הנגזרת accidents");
db.exec("ANALYZE; VACUUM;");
db.close();
console.log(`${out}\n${persons.toLocaleString("he-IL")} מעורבים · ${accidents.toLocaleString("he-IL")} תאונות · ${dictRows} שדות במילון · ${IDX.length} אינדקסים · ${(fs.statSync(out).size / 1048576).toFixed(1)} MB · ${fixedMonths} שמות חודש תוקנו`);
