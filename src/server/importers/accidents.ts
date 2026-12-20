// RSA accident table (xlsx or csv) -> table `accidents`.
// One row per accident, ~169 raw columns; we keep the ones the bulletin needs.
import ExcelJS from "exceljs";
import { parse } from "csv-parse";
import fs from "node:fs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "" || v === "NULL") return null;
  if (typeof v === "object" && v && "result" in v) v = (v as { result: unknown }).result;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const dateStr = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "string" && v && v !== "NULL") return v.slice(0, 10);
  return null;
};
const timeStr = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(11, 16);
  if (typeof v === "string" && v && v !== "NULL") return v.slice(0, 5);
  return null;
};
const text = (v: unknown): string | null => {
  if (v === null || v === undefined || v === "NULL") return null;
  if (typeof v === "object" && v && "result" in v) return String((v as { result: unknown }).result);
  return String(v);
};

const COLUMNS = `accident_id INTEGER, cbs_id INTEGER, event_date TEXT, event_time TEXT,
  year INTEGER, month INTEGER, day INTEGER, day_type INTEGER, day_night INTEGER, weekday INTEGER,
  light INTEGER, locality INTEGER, street1 INTEGER, street2 INTEGER, urban_junction INTEGER,
  road1 INTEGER, road2 INTEGER, accident_type INTEGER, severity_code INTEGER, speed_code INTEGER,
  route_shape INTEGER, single_route INTEGER, multi_route INTEGER, traffic_lights INTEGER,
  anchor_area INTEGER, district INTEGER, municipal_status INTEGER, locality_type INTEGER,
  is_urban INTEGER, is_junction INTEGER, killed INTEGER, severe INTEGER, light_inj INTEGER,
  severity TEXT, summary TEXT, x INTEGER, y INTEGER,
  cross_road INTEGER, cross_type INTEGER, cross_point INTEGER, cross_dir INTEGER, gk INTEGER`;
const NCOLS = 42;

export async function importAccidents(file: string, filename: string): Promise<ImportResult> {
  const ins = () => db.prepare(`INSERT INTO accidents VALUES (${Array(NCOLS).fill("?").join(",")})`);
  let n = 0;
  const idx: Record<string, number> = {};
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS accidents; CREATE TABLE accidents (${COLUMNS});`);
    const stmt = ins();
    const add = (get: (k: string) => unknown) => {
      const killed = num(get("Total_Killed_Injuries")) ?? 0;
      // a severe accident (code 812) has at least one severely injured person; in the latest months the accident file's injury count
      // lags behind the person-level file (Umm al-Fahm 2025: 4 against 5), so the count is never lower than one for such an accident (#166)
      const severe = Math.max(num(get("Total_Severe_Injuries")) ?? 0, num(get("Accident_Severity_Code")) === 812 ? 1 : 0);
      const sev = killed > 0 ? "fatal" : severe > 0 ? "severe" : "light";
      stmt.run(
        num(get("Accident_Id")), num(get("CBS_Accident_Id")), dateStr(get("Accident_Event_Date")), timeStr(get("Accident_Beginning_Time")),
        num(get("Accident_Year")), num(get("Accident_Month")), num(get("Accident_Day")), num(get("Day_Type_Code")), num(get("Day_Night_Code")), num(get("Day_In_Week_Code")),
        num(get("Light_Code")), num(get("Locality_Symbol_Code")), num(get("Street_Code1")), num(get("Street_Code2")), num(get("Urban_Junction_Code")),
        num(get("Road_Code1")), num(get("Road_Code2")), num(get("Accident_Type_Code")), num(get("Accident_Severity_Code")), num(get("Permitt_Speed_Code")),
        num(get("Route_Shape_Code")), num(get("Single_Route_Code")), num(get("Multi_Route_Code")), num(get("Traffic_Lights_Exist_Code")),
        num(get("Accident_Anchore_Area_Code")), num(get("District_Code")), num(get("Municipal_Status_Code")), num(get("Locality_Type_Code")),
        num(get("Is_Urban")), num(get("IS_Junction")), killed, severe, num(get("Total_Light_Injuries")) ?? 0,
        sev, text(get("Event_Summary")), num(get("X_LandMark")), num(get("Y_LandMark")),
        num(get("Cross_Road_Code")), num(get("Cross_Type_Code")), num(get("Cross_Point_Code")), num(get("Cross_Diraction_Code")), num(get("Accident_GK")),
      );
      n++;
    };
    if (/\.csv$/i.test(filename)) {
      let header: string[] | null = null;
      const parser = fs.createReadStream(file).pipe(parse({ bom: true, relax_column_count: true }));
      for await (const rec of parser as AsyncIterable<string[]>) {
        if (!header) { header = rec; header.forEach((h, i) => (idx[h] = i)); continue; }
        add((k) => rec[idx[k] ?? -1]);
      }
    } else {
      const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, {
        sharedStrings: "cache", styles: "ignore", hyperlinks: "ignore", worksheets: "emit",
      });
      let done = false;
      for await (const ws of reader) {
        if (done) continue;
        let header: string[] | null = null;
        for await (const row of ws) {
          const vals = (row.values as unknown[]).slice(1);
          if (!header) {
            if (!vals.includes("Accident_Id")) break;
            header = vals.map(String);
            header.forEach((h, i) => (idx[h] = i));
            continue;
          }
          add((k) => vals[idx[k] ?? -1]);
        }
        if (header) done = true;
      }
    }
    if (!n) throw new Error("לא נמצאו שורות תאונה. ודאו שזה קובץ טבלת האחוד (עמודה Accident_Id).");
    db.exec(`CREATE INDEX idx_acc_loc_year ON accidents(locality, year); CREATE INDEX idx_acc_cbs ON accidents(cbs_id); CREATE INDEX idx_acc_gk ON accidents(gk);`);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const y = db.prepare("SELECT MIN(year) a, MAX(year) b FROM accidents").get() as { a: number; b: number };
  const detail = `שנים ${y.a}–${y.b}`;
  recordSource("accidents", filename, n, detail);
  return { rows: n, detail };
}
