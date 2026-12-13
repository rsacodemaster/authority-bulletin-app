// Ministry of Transport / Netivei Israel national model (v0.90): 1,381 traffic analysis zones (TAZ).
//   Arzi_Taz_v090.geojson -> taz_zones (boundaries + attributes)
//   arzi_v090.csv         -> taz_data  (population, employment, sector, age x gender, motorisation; base year + forecasts)
import fs from "node:fs";
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv, toNum } from "./csvutil.ts";

interface TazFeature {
  properties: Record<string, unknown>;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] } | null;
}

export async function importTazZones(file: string, filename: string): Promise<ImportResult> {
  let gj: { features?: TazFeature[] };
  try { gj = JSON.parse(fs.readFileSync(file, "utf8")); } catch { throw new Error("הקובץ אינו GeoJSON תקין."); }
  const feats = gj.features ?? [];
  if (!feats.length || feats[0]?.properties?.TAZ === undefined)
    throw new Error("לא נמצאו אזורי תנועה. נדרש קובץ Arzi_Taz (GeoJSON) עם השדה TAZ.");
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS taz_zones; CREATE TABLE taz_zones (taz INTEGER PRIMARY KEY, descr TEXT, muni TEXT,
      mahoz TEXT, nafa TEXT, sz33 TEXT, area REAL, cx REAL, cy REAL, minx REAL, miny REAL, maxx REAL, maxy REAL, geom TEXT);`);
    const ins = db.prepare("INSERT INTO taz_zones VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    let n = 0;
    for (const f of feats) {
      const p = f.properties, g = f.geometry;
      if (!g) continue;
      const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as number[][][][];
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) {
        if (x! < minx) minx = x!; if (x! > maxx) maxx = x!; if (y! < miny) miny = y!; if (y! > maxy) maxy = y!;
      }
      const round = polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => [Math.round(x! * 1e5) / 1e5, Math.round(y! * 1e5) / 1e5])));
      ins.run(Number(p.TAZ), str(p.Description), str(p.MuniName), str(p.MahozName), str(p.NafaName), str(p.SZ33_name),
        num(p.Area), num(p.centroidX), num(p.centroidY), minx, miny, maxx, maxy, JSON.stringify(round));
      n++;
    }
    db.exec("COMMIT");
    recordSource("taz_zones", filename, n, `${n.toLocaleString("he-IL")} אזורי תנועה`);
    return { rows: n, detail: `${n} אזורי תנועה` };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export const TAZ_AGE = ["M014", "F014", "M1519", "F1519", "M2024", "F2024", "M2534", "F2534", "M3564", "F3564", "M65P", "F65P"] as const;
const TAZ_COLS = ["Pop", "Emp", "Jew", "Haredi", "Arab", "HHs", "SE", "Type", "SpcZone", "MR", "cars", ...TAZ_AGE] as const;

export async function importTazData(file: string, filename: string): Promise<ImportResult> {
  const { header, rows } = readCsv(file);
  const idx = (h: string) => header.findIndex((x) => x.toLowerCase() === h.toLowerCase());
  const need = ["scenario", "year", "taz", ...TAZ_COLS];
  const missing = need.filter((c) => idx(c) < 0);
  if (missing.length) throw new Error(`חסרות עמודות בקובץ נתוני אזורי התנועה: ${missing.join(", ")}`);
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS taz_data; CREATE TABLE taz_data (scenario TEXT, year INTEGER, taz INTEGER, ${TAZ_COLS.map((c) => `${c} REAL`).join(", ")},
      PRIMARY KEY (scenario, year, taz));`);
    const ins = db.prepare(`INSERT OR REPLACE INTO taz_data VALUES (?,?,?,${TAZ_COLS.map(() => "?").join(",")})`);
    let n = 0;
    for (const r of rows) {
      const taz = toNum(r[idx("taz")]), year = toNum(r[idx("year")]);
      if (taz === null || year === null) continue;
      ins.run(String(r[idx("scenario")]).trim(), year, taz, ...TAZ_COLS.map((c) => toNum(r[idx(c)])));
      n++;
    }
    db.exec("COMMIT");
    const sc = db.prepare("SELECT group_concat(DISTINCT scenario || ' ' || year) s FROM taz_data").get() as { s: string };
    recordSource("taz_data", filename, n, sc.s);
    return { rows: n, detail: sc.s };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v).trim());
const num = (v: unknown) => (typeof v === "number" ? v : v === null || v === undefined ? null : Number(v));
