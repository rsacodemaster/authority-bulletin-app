// CBS "קובץ הרשויות המקומיות" (xlsx) -> wide tables, one per data sheet.
// Multi-row headers are flattened to "group | year | header | subheader" (same as the original SQLite build).
import ExcelJS from "exceljs";
import { db, ident, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";

interface SheetCfg {
  prefix: string;
  table: string;
  groupRows: number[]; // 0-based rows holding (merged) group headers, forward-filled
  headerRows: number[];
  firstData: number;
}

const SHEETS: SheetCfg[] = [
  { prefix: "נתונים פיזיים", table: "physical_demographics", groupRows: [1, 2], headerRows: [3, 4], firstData: 5 },
  { prefix: "נתוני תקציב", table: "budget", groupRows: [2], headerRows: [3], firstData: 4 },
  { prefix: "סקרי כוח", table: "labor_expenditure_surveys", groupRows: [1, 2], headerRows: [3, 4], firstData: 5 },
  { prefix: "נתוני הסקר", table: "social_survey", groupRows: [1, 2], headerRows: [3, 4, 5], firstData: 6 },
];

type Cell = string | number | Date | null;

const clean = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellValue((v as { result: ExcelJS.CellValue }).result);
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("");
    if ("text" in v) return String((v as { text: unknown }).text);
    return null;
  }
  return v as Cell;
}

function colLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

export async function importAuthorities(file: string, filename: string): Promise<ImportResult> {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, {
    sharedStrings: "cache", styles: "ignore", hyperlinks: "ignore", worksheets: "emit",
  });
  // Streaming reader doesn't expose sheet names with worksheets, so read them from the workbook.xml via a 2nd pass.
  const names: string[] = [];
  const sheets: { name: string; rows: Cell[][] }[] = [];
  const wbNames = await sheetNames(file);
  let i = 0;
  for await (const ws of reader) {
    const rows: Cell[][] = [];
    for await (const row of ws) {
      const vals = (row.values as ExcelJS.CellValue[]).slice(1).map(cellValue);
      rows[row.number - 1] = vals;
    }
    for (let r = 0; r < rows.length; r++) rows[r] ??= [];
    sheets.push({ name: wbNames[i] ?? `sheet${i}`, rows });
    names.push(wbNames[i] ?? "");
    i++;
  }

  let total = 0;
  const top: [string, number, string, string][] = [];
  const colMap: [string, string, string][] = [];
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS sheet_top_text; DROP TABLE IF EXISTS column_map; DROP TABLE IF EXISTS notes;
             DROP TABLE IF EXISTS authority_notes; DROP TABLE IF EXISTS corrections;`);
    for (const cfg of SHEETS) {
      const sh = sheets.find((s) => s.name.trim().startsWith(cfg.prefix));
      if (!sh) continue;
      total += loadWide(sh.rows, cfg, top, colMap);
    }
    const notes = sheets.find((s) => s.name.trim().startsWith("הערות"));
    if (notes) {
      db.exec("CREATE TABLE notes (sheet, col, row, note); CREATE TABLE authority_notes (authority_name, authority_code, war_activity);");
      const a = db.prepare("INSERT INTO notes VALUES (?,?,?,?)");
      const b = db.prepare("INSERT INTO authority_notes VALUES (?,?,?)");
      for (const r of notes.rows.slice(1)) {
        const g = (i: number) => (r[i] === undefined ? null : (r[i] as string | number | null));
        if ([0, 1, 2, 3].some((i) => g(i) !== null)) a.run(g(0) === null ? null : clean(g(0)), g(1), g(2), g(3));
        if ([5, 6, 7].some((i) => g(i) !== null)) b.run(g(5), g(6), g(7));
      }
    }
    const corr = sheets.find((s) => s.name.trim().startsWith("תיקונים"));
    if (corr) {
      db.exec("CREATE TABLE corrections (sheet, col, row, change_text, change_date)");
      const c = db.prepare("INSERT INTO corrections VALUES (?,?,?,?,?)");
      for (const r of corr.rows.slice(1)) {
        const g = (i: number) => (r[i] === undefined ? null : (r[i] as string | number | null));
        if ([0, 1, 2, 3, 4].some((i) => g(i) !== null)) c.run(g(0), g(1), g(2), g(3), g(4));
      }
    }
    db.exec("CREATE TABLE sheet_top_text (table_name, excel_row, excel_col, text); CREATE TABLE column_map (table_name, column_name, excel_column_letter);");
    const t = db.prepare("INSERT INTO sheet_top_text VALUES (?,?,?,?)");
    top.forEach((r) => t.run(...r));
    const m = db.prepare("INSERT INTO column_map VALUES (?,?,?)");
    colMap.forEach((r) => m.run(...r));
    if (!total) throw new Error("לא נמצאו גיליונות נתונים. ודאו שזה קובץ הרשויות המקומיות של הלמ״ס.");
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const phys = db.prepare("SELECT COUNT(*) c FROM physical_demographics WHERE row_type='authority'").get() as { c: number };
  const detail = `${phys.c} רשויות`;
  recordSource("authorities", filename, total, detail);
  return { rows: total, detail };
}

function loadWide(rows: Cell[][], cfg: SheetCfg, top: [string, number, string, string][], colMap: [string, string, string][]): number {
  const n = Math.max(...rows.map((r) => r.length));
  const at = (r: number, j: number): Cell => rows[r]?.[j] ?? null;
  const used: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let r = 1; r < rows.length; r++) if (at(r, j) !== null) { used.push(j); break; }
  }
  const cols: string[] = [];
  const seen = new Map<string, number>();
  const gfill: string[] = cfg.groupRows.map(() => "");
  for (const j of used) {
    const parts: string[] = [];
    cfg.groupRows.forEach((gi, k) => {
      const v = clean(at(gi, j));
      if (v) gfill[k] = v;
      if (gfill[k] && j > 0) parts.push(gfill[k]!);
    });
    for (const hi of cfg.headerRows) {
      const v = clean(at(hi, j));
      if (v) parts.push(v);
    }
    let name = [...new Set(parts)].join(" | ") || `col_${j}`;
    if (j === 0) name = "שם הרשות";
    const c = (seen.get(name) ?? 0) + 1;
    seen.set(name, c);
    if (c > 1) name += ` (${c})`;
    cols.push(name);
  }
  const data: (Cell | string)[][] = [];
  let section: string | null = null;
  for (let r = cfg.firstData; r < rows.length; r++) {
    const vals = used.map((j) => at(r, j));
    const nonNull = vals.filter((v) => v !== null).length;
    if (nonNull === 0) continue;
    if (nonNull <= 1 && vals[0] !== null) { section = clean(vals[0]); continue; }
    data.push([vals[1] !== null && vals[1] !== undefined ? "authority" : "aggregate", ...vals, section]);
  }
  for (let r = 0; r < Math.min(...cfg.groupRows, ...cfg.headerRows); r++) {
    (rows[r] ?? []).forEach((v, j) => { if (v !== null && v !== undefined) top.push([cfg.table, r + 1, colLetter(j + 1), clean(v)]); });
  }
  used.forEach((j, k) => colMap.push([cfg.table, cols[k]!, colLetter(j + 1)]));
  const all = ["row_type", ...cols, "section"];
  db.exec(`DROP TABLE IF EXISTS ${cfg.table}; CREATE TABLE ${cfg.table} (${all.map((c) => ident(c)).join(", ")});`);
  const ins = db.prepare(`INSERT INTO ${cfg.table} VALUES (${all.map(() => "?").join(",")})`);
  for (const d of data) ins.run(...(d as (string | number | null)[]).map((x) => (x === undefined ? null : (x as string | number | null))));
  db.exec(`CREATE INDEX idx_${cfg.table}_name ON ${cfg.table}(${ident("שם הרשות")}); CREATE INDEX idx_${cfg.table}_type ON ${cfg.table}(row_type);`);
  return data.length;
}

/** Sheet names in workbook order (the streaming reader doesn't give them). */
async function sheetNames(file: string): Promise<string[]> {
  const wb = new ExcelJS.Workbook();
  // Reading the whole book just for names is wasteful for big files; this file is ~1 MB.
  await wb.xlsx.readFile(file);
  return wb.worksheets.map((w) => w.name);
}
