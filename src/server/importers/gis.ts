// GISrael street network (ISR_STR.geojson, one GeoJSON feature per line) ->
//   gis_segments  geometry + attributes per road segment (map, speed limits, lanes)
//   streets       street names by locality + CBS street code
//   street_stats  per street: length (m), speed limit, lanes, main/secondary. The length here is only a fallback (and drives the
//                 network speed/lane shares): the street-length file (street_lengths) is the primary source of street lengths.
//
// Street length rule: a street drawn as one line counts its full length; a street drawn as two parallel one-way lines
// (divided road) counts half of their summed length. We detect the double line per segment: a one-way segment (OneWay ft/tf)
// of the same street, running the opposite way within 35 m, means "dual carriageway". Verified against the street-length
// file: Yavne Sanhedrin 2,751 m (file 2,739), Holon Kugel 685 m (file 679), Jerusalem Blvd Holon 3,399 m (file 3,899).
import fs from "node:fs";
import readline from "node:readline";
import { db, recordSource } from "../db.ts";
import { encodeParts } from "../geo.ts";
import type { ImportResult } from "../sources.ts";

// Segments that are not part of the motor-traffic street network.
const SKIP_FUNC = new Set([
  "Pedestrian Path", "Pedestrian Crossing", "Pedestrian Bridge", "Parking", "Access to Parking", "Underground Parking", "Virtual Link",
  "Entrance to Gas Station", "Exit from Gas Station", "Access to Gas Station", "Bicycle Track", "Dirt Road", "Urban Dirt Road", "4x4 Road",
]);
export const MAJOR_FUNC = new Set(["Highway", "Main Road", "Major Road", "Main Circular Road", "Main Connector", "Tunnel", "Bridge", "Ramp", "Upper Ramp", "Slip Way", "Circular Road"]);

interface Feature { properties: Record<string, unknown>; geometry?: { type: string; coordinates: number[][][] | number[][] } | null }

/** Case-insensitive property lookup over a list of candidate names (shapefile exports truncate to 10 chars). */
function prop(p: Record<string, unknown>, ...names: string[]): unknown {
  for (const n of names) if (p[n] !== undefined && p[n] !== null && p[n] !== "") return p[n];
  const lower = new Map(Object.keys(p).map((k) => [k.toLowerCase(), k]));
  for (const n of names) { const k = lower.get(n.toLowerCase()); if (k && p[k] !== null && p[k] !== "") return p[k]; }
  return null;
}
const numOr = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };

/** Number of lanes from the GISrael lanes string, e.g. "<CB0><..><..><..>" -> 3 (letters of the first group). */
export function laneCount(s: unknown): number | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const first = /<([^>]*)>/.exec(s)?.[1] ?? s;
  const letters = first.split("!")[0]!.match(/[A-Z]/g);
  return letters && letters.length ? letters.length : null;
}

const R = 6371008.8;
/** Geodesic length (m) of lon/lat polylines. */
export function lengthM(parts: number[][][]): number {
  let t = 0;
  for (const pts of parts) for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1]!, [x2, y2] = pts[i]!;
    const p1 = (y1! * Math.PI) / 180, p2 = (y2! * Math.PI) / 180, dp = p2 - p1, dl = ((x2! - x1!) * Math.PI) / 180;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    t += 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  return t;
}

interface OneWaySeg { id: number; key: string; pts: [number, number][]; bearing: number; mid: [number, number] }
const toM = (lon: number, lat: number): [number, number] => [lon * 111320 * Math.cos((31.5 * Math.PI) / 180), lat * 110574];
function distToPolyline(p: [number, number], pts: [number, number][]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

export async function importGis(file: string, filename: string): Promise<ImportResult> {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8", highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  const names = new Map<string, string>();
  const oneWay: OneWaySeg[] = [];
  let segments = 0, features = 0, shapeLenUsed = 0;
  const seen = { oneway: false, lanes: false, speed: false };
  const fields = new Set<string>();
  db.exec("BEGIN");
  try {
    db.exec(`DROP TABLE IF EXISTS gis_segments; DROP TABLE IF EXISTS streets; DROP TABLE IF EXISTS street_stats;
      CREATE TABLE gis_segments (id INTEGER PRIMARY KEY, city INTEGER, street INTEGER, func TEXT, speed INTEGER, lanes INTEGER,
        oneway INTEGER, roadtype INTEGER, len REAL, dual INTEGER DEFAULT 0, minx REAL, miny REAL, maxx REAL, maxy REAL, geom TEXT);
      CREATE TABLE streets (locality INTEGER, street_code INTEGER, name TEXT);`);
    const ins = db.prepare("INSERT INTO gis_segments (id, city, street, func, speed, lanes, oneway, roadtype, len, minx, miny, maxx, maxy, geom) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for await (const line of rl) {
      if (!line.startsWith('{"type":"Feature"')) continue;
      features++;
      const f = JSON.parse(line.replace(/,\s*$/, "")) as Feature;
      const p = f.properties;
      if (features <= 5) Object.keys(p).forEach((k) => fields.add(k));
      const cityRaw = numOr(prop(p, "CityCode"));
      const funcRaw = String(prop(p, "RoadFuncti", "RoadFunction") ?? "");
      // segments outside settlements: keep only the main interurban network (for regional-council maps), as city 0
      if (cityRaw === null && !MAJOR_FUNC.has(funcRaw)) continue;
      const city = cityRaw ?? 0;
      const streetCode = numOr(prop(p, "StreetCode"));
      const streetName = prop(p, "Street");
      if (typeof streetName === "string" && streetName.trim() && streetCode && streetCode > 0) {
        const k = `${city}/${streetCode}`;
        if (!names.has(k)) names.set(k, streetName.trim());
      }
      const func = String(prop(p, "RoadFuncti", "RoadFunction") ?? "");
      if (SKIP_FUNC.has(func) || !f.geometry) continue;
      const parts = (f.geometry.type === "LineString" ? [f.geometry.coordinates as number[][]] : (f.geometry.coordinates as number[][][]));
      // OneWay in ISR_STR: "ft" = one-way along the digitised direction, "tf" = against it, "2" = two-way, "N" = unspecified
      // (older exports used numbers 1/-1/2). Without this mapping "ft"/"tf" were read as null and the half rule never fired (#136).
      const owRaw = prop(p, "OneWay", "RoadDirection", "RoadDirect");
      const ow = typeof owRaw === "string" && /^ft$/i.test(owRaw.trim()) ? 1 : typeof owRaw === "string" && /^tf$/i.test(owRaw.trim()) ? -1 : numOr(owRaw);
      if (ow === 1000 || ow === 2000) continue; // closed to motor traffic / planned road
      const fs1 = numOr(prop(p, "FromSpeedL", "FSpeedLim")), ts1 = numOr(prop(p, "ToSpeedL", "TSpeedLim")), ap = numOr(prop(p, "AprxSpeedL", "AprxSpeedLimit", "AprxSpeedl"));
      const speed = Math.max(fs1 ?? 0, ts1 ?? 0) || ap || null;
      const lanes = Math.max(laneCount(prop(p, "FLanes")) ?? 0, laneCount(prop(p, "TLanes")) ?? 0) || null;
      const geoLen = lengthM(parts);
      const shapeLen = numOr(prop(p, "Shape_Length", "SHAPE_Length", "Shape_Leng", "Length"));
      // Prefer SHAPE_LENGTH when it is in metres (it is in degrees if the layer was exported in WGS84).
      let len = geoLen;
      if (shapeLen !== null && geoLen > 0 && shapeLen / geoLen > 0.8 && shapeLen / geoLen < 1.25) { len = shapeLen; shapeLenUsed++; }
      if (ow !== null) seen.oneway = true;
      if (lanes) seen.lanes = true;
      if (speed) seen.speed = true;
      segments++;
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const pt of parts) for (const [x, y] of pt) { if (x! < minx) minx = x!; if (x! > maxx) maxx = x!; if (y! < miny) miny = y!; if (y! > maxy) maxy = y!; }
      ins.run(segments, city, streetCode, func, speed, lanes, ow, numOr(prop(p, "RoadType")), len, minx, miny, maxx, maxy, encodeParts(parts));
      if ((ow === 1 || ow === -1) && streetCode && streetCode > 0) {
        const pts = parts.flat().map(([x, y]) => toM(x!, y!));
        if (ow === -1) pts.reverse();
        const a = pts[0]!, b = pts[pts.length - 1]!;
        oneWay.push({ id: segments, key: `${city}/${streetCode}`, pts, bearing: Math.atan2(b[1] - a[1], b[0] - a[0]), mid: pts[Math.floor(pts.length / 2)]! });
      }
    }
    if (!features) throw new Error("לא נמצאו אלמנטים בקובץ. נדרש GeoJSON של רשת הרחובות (ISR_STR) כשכל אלמנט בשורה נפרדת.");

    // ---- dual-carriageway detection, per street ----
    const byStreet = new Map<string, OneWaySeg[]>();
    for (const s of oneWay) { const arr = byStreet.get(s.key); if (arr) arr.push(s); else byStreet.set(s.key, [s]); }
    const setDual = db.prepare("UPDATE gis_segments SET dual=1 WHERE id=?");
    let dualCount = 0;
    for (const segs of byStreet.values()) {
      if (segs.length < 2) continue;
      for (const s of segs) {
        for (const o of segs) {
          if (o === s) continue;
          let d = Math.abs(s.bearing - o.bearing); if (d > Math.PI) d = 2 * Math.PI - d;
          if (d < (3 * Math.PI) / 4) continue; // not opposite directions
          if (Math.abs(s.mid[0] - o.mid[0]) > 3000 || Math.abs(s.mid[1] - o.mid[1]) > 3000) continue;
          if (distToPolyline(s.mid, o.pts) <= 35) { setDual.run(s.id); dualCount++; break; }
        }
      }
    }

    const ns = db.prepare("INSERT INTO streets VALUES (?,?,?)");
    for (const [k, name] of names) {
      const [c, s] = k.split("/");
      ns.run(Number(c), Number(s), name);
    }
    db.exec(`CREATE INDEX idx_gis_city ON gis_segments(city, street); CREATE INDEX idx_gis_bbox ON gis_segments(city, minx, maxx); CREATE INDEX idx_streets ON streets(locality, street_code);
      CREATE TABLE street_stats AS
        SELECT city, street,
          SUM(CASE WHEN dual=1 THEN len/2.0 ELSE len END) AS length_m,
          SUM(len) AS drawn_m, SUM(dual) AS dual_segs, COUNT(*) AS segs,
          SUM(CASE WHEN oneway IN (1,-1) AND dual=0 THEN len ELSE 0 END) AS oneway_m,
          SUM(CASE WHEN func IN (${[...MAJOR_FUNC].map((f) => `'${f}'`).join(",")}) THEN len ELSE 0 END) * 1.0 / SUM(len) AS main_share,
          NULL AS speed, NULL AS lanes
        FROM gis_segments WHERE street > 0 AND city > 0 GROUP BY city, street;
      CREATE INDEX idx_street_stats ON street_stats(city, street);`);
    // length-weighted mode of speed limit and lanes per street
    for (const c of ["speed", "lanes"] as const) {
      db.exec(`UPDATE street_stats SET ${c} = (SELECT ${c} FROM gis_segments g WHERE g.city=street_stats.city AND g.street=street_stats.street AND ${c} > 0
        GROUP BY ${c} ORDER BY SUM(len) DESC LIMIT 1)`);
    }
    db.exec("COMMIT");
    const warn = [!seen.oneway && "לא נמצא שדה כיווניות (OneWay)", !seen.lanes && "לא נמצאו נתוני נתיבים", !seen.speed && "לא נמצאו מהירויות מותרות"].filter(Boolean).join("; ");
    const detail = `${segments.toLocaleString("he-IL")} קטעי דרך · ${names.size.toLocaleString("he-IL")} רחובות · ${dualCount.toLocaleString("he-IL")} קטעים בקו כפול · אורך לפי ${shapeLenUsed > segments / 2 ? "SHAPE_LENGTH" : "חישוב גאומטרי"}${warn ? " · ⚠ " + warn + ` (שדות בקובץ: ${[...fields].join(", ")})` : ""}`;
    recordSource("gis", filename, features, detail);
    recordSource("streets", `${filename} (שמות רחובות מרשת GIS)`, names.size, "נוצר מרשת הרחובות");
    return { rows: features, detail };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
