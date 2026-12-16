// Central authority working file RASHUYOT_PR (257 local authorities), prepared by the Ralbad research team.
// One row per authority: yearly population 2021-2025, the population used for per-10,000 rates (5-year average,
// or the active years for authorities founded mid-period) and the comparison group (CBS settlement form).
// Headers are bilingual ("עברית / english"); columns are matched on the English half.
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv, toNum } from "./csvutil.ts";

const YEARS = [2021, 2022, 2023, 2024, 2025];

export async function importAuthorityMaster(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const col = (name: string) => header.findIndex((h) => (h.split("/").pop() ?? "").trim().toLowerCase() === name);
  const need = ["authority_code", "locality_code", "municipal_status_code", "authority_name", "authority_type", "district", ...YEARS.map((y) => `pop_${y}`), "pop_for_10k_rate", "authority_group_code", "authority_group_name"];
  const idx: Record<string, number> = {};
  for (const n of need) {
    idx[n] = col(n);
    if (idx[n]! < 0) throw new Error(`חסרה עמודה ${n} בקובץ הרשויות הארצי (RASHUYOT_PR)`);
  }
  // Optional column: 1 = the authority gets a bulletin translated to Arabic
  const arCol = col("translate_ar");
  const str = (r: string[], n: string) => (r[idx[n]!] ?? "").trim();

  const data = rows.filter((r) => toNum(r[idx.authority_code!]) !== null);
  const codes = new Set<number>();
  const warnings: string[] = [];
  for (const r of data) {
    const c = toNum(r[idx.authority_code!])!;
    if (codes.has(c)) throw new Error(`סמל רשות כפול: ${c}`);
    codes.add(c);
    if (toNum(r[idx.pop_for_10k_rate!]) === null) throw new Error(`חסרה אוכלוסייה לחישוב שיעור ברשות ${c}`);
  }

  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS authority_master; DROP TABLE IF EXISTS authority_groups;
      CREATE TABLE authority_master (authority_code INTEGER PRIMARY KEY, locality_code INTEGER, municipal_status_code TEXT, name TEXT, authority_type TEXT, district TEXT,
        pop_2021 REAL, pop_2022 REAL, pop_2023 REAL, pop_2024 REAL, pop_2025 REAL, pop_10k REAL, group_code INTEGER, group_name TEXT, translate_ar INTEGER);
      CREATE TABLE authority_groups (group_code INTEGER PRIMARY KEY, group_name TEXT, authorities INTEGER);`);
    const ins = db.prepare("INSERT INTO authority_master VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    const groups = new Map<number, { name: string; n: number }>();
    for (const r of data) {
      const code = toNum(r[idx.authority_code!])!;
      const loc = toNum(r[idx.locality_code!]);
      const pops = YEARS.map((y) => toNum(r[idx[`pop_${y}`]!]));
      const p10 = toNum(r[idx.pop_for_10k_rate!])!;
      const act = pops.filter((v): v is number => v !== null && v > 0);
      if (act.length && Math.abs(act.reduce((a, b) => a + b, 0) / act.length - p10) > 0.1) warnings.push(`${code}: ממוצע האוכלוסייה שונה מהשדה pop_for_10k_rate`);
      const gc = toNum(r[idx.authority_group_code!])!, gn = str(r, "authority_group_name");
      groups.set(gc, { name: gn, n: (groups.get(gc)?.n ?? 0) + 1 });
      ins.run(code, loc ? loc : null, str(r, "municipal_status_code"), str(r, "authority_name"), str(r, "authority_type"), str(r, "district"), ...pops, p10, gc, gn, arCol >= 0 ? (toNum(r[arCol]) ? 1 : 0) : 0);
    }
    const ig = db.prepare("INSERT INTO authority_groups VALUES (?,?,?)");
    for (const [gc, g] of groups) ig.run(gc, g.name, g.n);
    db.exec("CREATE INDEX idx_am_group ON authority_master(group_code)");
    db.exec("COMMIT");
    const detail = `${groups.size} קבוצות השוואה${warnings.length ? ` · ${warnings.length} אזהרות` : ""}`;
    recordSource("authority_master", filename, data.length, detail);
    return { rows: data.length, detail };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
