// Points of interest for the micro-analysis (risk hotspots near schools, bus stops, elderly centres, leisure areas).
// CSV with coordinates: X/Y in ITM (Israel TM Grid), or lon/lat (WGS84). An optional name column is kept for labels.
// Typical sources (data.gov.il): educational institutions (מוסדות חינוך), bus stops (תחנות תחבורה ציבורית / GTFS stops.txt).
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { itmToWgs84 } from "../geo.ts";
import { readCsv, toNum } from "./csvutil.ts";

export const POI_KINDS = {
  poi_schools: "מוסדות חינוך",
  poi_bus: "תחנות אוטובוס",
  poi_elderly: "מרכזים לגיל השלישי",
  poi_leisure: "מרכזי בילוי ומסחר",
} as const;
export type PoiKind = keyof typeof POI_KINDS;

export function poiImporter(kind: PoiKind) {
  return async (file: string, filename: string): Promise<ImportResult> => {
    const { header, rows } = readCsv(file);
    const h = (re: RegExp) => header.findIndex((x) => re.test(x.trim()));
    const ix = h(/^(x|itm_?x|easting|קואורדינטה_?x|נ.צ_?x)$/i), iy = h(/^(y|itm_?y|northing|קואורדינטה_?y|נ.צ_?y)$/i);
    const ilon = h(/^(lon|lng|long|longitude|stop_lon|קו.?אורך)$/i), ilat = h(/^(lat|latitude|stop_lat|קו.?רוחב)$/i);
    const iname = h(/^(name|stop_name|שם.*|institution.?name|שם_מוסד)$/i);
    if ((ix < 0 || iy < 0) && (ilon < 0 || ilat < 0))
      throw new Error(`נדרשות עמודות X/Y (רשת ישראל) או lon/lat. עמודות בקובץ: ${header.join(", ")}`);
    db.exec("BEGIN");
    try {
      db.exec("CREATE TABLE IF NOT EXISTS poi (kind TEXT, name TEXT, lon REAL, lat REAL)");
      db.prepare("DELETE FROM poi WHERE kind=?").run(kind);
      const ins = db.prepare("INSERT INTO poi VALUES (?,?,?,?)");
      let n = 0;
      for (const r of rows) {
        let lon: number | null = null, lat: number | null = null;
        if (ilon >= 0 && ilat >= 0) { lon = toNum(r[ilon]); lat = toNum(r[ilat]); }
        if ((lon === null || lat === null) && ix >= 0 && iy >= 0) {
          const x = toNum(r[ix]), y = toNum(r[iy]);
          if (x !== null && y !== null && x > 100000 && x < 300000 && y > 350000 && y < 800000) [lon, lat] = itmToWgs84(x, y);
        }
        if (lon === null || lat === null || lon < 34 || lon > 36.5 || lat < 29 || lat > 33.5) continue;
        ins.run(kind, iname >= 0 ? (r[iname] ?? "").trim() : null, lon, lat);
        n++;
      }
      if (!n) throw new Error("לא נמצאו נקודות עם קואורדינטות תקינות בישראל.");
      db.exec("COMMIT");
      recordSource(kind, filename, n, `${n.toLocaleString("he-IL")} ${POI_KINDS[kind]}`);
      return { rows: n, detail: `${n} ${POI_KINDS[kind]}` };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
}
