// Spatial layer: national-model traffic zones (TAZ).
//  - assigns every geolocated accident to a zone (point in polygon, ITM -> WGS84)
//  - links zones to authorities (zone's "main authority" name, or the authority that owns most of the zone's accidents)
//  - calibrates zone population to the CBS authority total (TAZ base year 2020 x CBS / sum of zones)
import { q, q1, tableExists } from "./db.ts";
import { itmToWgs84 } from "./geo.ts";

export interface Zone {
  taz: number; descr: string; muni: string; area: number; bbox: [number, number, number, number];
  polys: number[][][][];
  pop: number; emp: number; jew: number; haredi: number; arab: number; age65: number; age0_14: number; age15_19: number; se: number | null; type: number | null;
}

export const SECTOR_LABEL: Record<string, string> = { general: "חברה כללית", haredi: "חברה חרדית", arab: "חברה ערבית", mixed: "מעורב", none: "ללא אוכלוסייה" };
export function mainSector(z: Pick<Zone, "pop" | "jew" | "haredi" | "arab">): keyof typeof SECTOR_LABEL {
  if (!z.pop) return "none";
  const s = [["general", z.jew], ["haredi", z.haredi], ["arab", z.arab]] as const;
  const best = [...s].sort((a, b) => b[1] - a[1])[0]!;
  return best[1] / z.pop >= 0.6 ? best[0] : "mixed";
}

function inRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]!, yi = ring[i]![1]!, xj = ring[j]![0]!, yj = ring[j]![1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function inZone(z: Zone, lon: number, lat: number): boolean {
  if (lon < z.bbox[0] || lon > z.bbox[2] || lat < z.bbox[1] || lat > z.bbox[3]) return false;
  return z.polys.some((poly) => inRing(lon, lat, poly[0]!) && !poly.slice(1).some((hole) => inRing(lon, lat, hole)));
}

export interface ZoneIndex {
  zones: Map<number, Zone>;
  /** accident rowid -> taz */
  accZone: Map<number, number>;
  /** authority code -> taz list */
  authZones: Map<number, number[]>;
  /** authority code -> calibration factor (CBS pop / sum TAZ pop) */
  factor: Map<number, number>;
  dataYear: string;
  stats: { accWithXY: number; accInZone: number };
}

const normName = (s: string) => s.trim()
  .replace(/^(מועצה מקומית|מועצה אזורית|מוצעה אזורית|עיריית|עירית)\s*/g, "").replace(/\s*ומועצה אזורית.*$/, "")
  .replace(/קריית/g, "קרית").replace(/יי/g, "י").replace(/וו/g, "ו").replace(/[\s\-–־"'׳״`.]/g, "");

export function buildZoneIndex(authorities: { code: number; name: string; pop: number }[]): ZoneIndex | null {
  if (!tableExists("taz_zones") || !tableExists("taz_data")) return null;
  const base = q1<{ scenario: string; year: number }>("SELECT scenario, year FROM taz_data WHERE scenario='base' ORDER BY year LIMIT 1")
    ?? q1<{ scenario: string; year: number }>("SELECT scenario, year FROM taz_data ORDER BY year LIMIT 1");
  if (!base) return null;
  const data = new Map(q(`SELECT * FROM taz_data WHERE scenario=? AND year=?`, base.scenario, base.year).map((r) => [Number(r.taz), r]));
  const zones = new Map<number, Zone>();
  for (const r of q("SELECT * FROM taz_zones")) {
    const d = data.get(Number(r.taz));
    const v = (k: string) => Number(d?.[k] ?? 0);
    zones.set(Number(r.taz), {
      taz: Number(r.taz), descr: String(r.descr ?? ""), muni: String(r.muni ?? ""), area: Number(r.area ?? 0),
      bbox: [Number(r.minx), Number(r.miny), Number(r.maxx), Number(r.maxy)], polys: JSON.parse(String(r.geom)),
      pop: v("Pop"), emp: v("Emp"), jew: v("Jew"), haredi: v("Haredi"), arab: v("Arab"),
      age65: v("M65P") + v("F65P"), age0_14: v("M014") + v("F014"), age15_19: v("M1519") + v("F1519"),
      se: d?.SE === null || d?.SE === undefined ? null : Number(d.SE), type: d?.Type === null || d?.Type === undefined ? null : Number(d.Type),
    });
  }
  // coarse grid index (0.05 deg) over zone bboxes
  const G = 0.05, grid = new Map<string, Zone[]>();
  for (const z of zones.values())
    for (let gx = Math.floor(z.bbox[0] / G); gx <= Math.floor(z.bbox[2] / G); gx++)
      for (let gy = Math.floor(z.bbox[1] / G); gy <= Math.floor(z.bbox[3] / G); gy++) {
        const k = `${gx}/${gy}`; const a = grid.get(k); if (a) a.push(z); else grid.set(k, [z]);
      }
  const accZone = new Map<number, number>();
  const owner = new Map<number, Map<number, number>>(); // taz -> locality -> count
  let withXY = 0;
  for (const a of q<{ id: number; x: number; y: number; loc: number }>("SELECT rowid id, x, y, locality loc FROM accidents WHERE x>0 AND y>0")) {
    withXY++;
    const [lon, lat] = itmToWgs84(Number(a.x), Number(a.y));
    const cand = grid.get(`${Math.floor(lon / G)}/${Math.floor(lat / G)}`) ?? [];
    const z = cand.find((c) => inZone(c, lon, lat));
    if (!z) continue;
    accZone.set(Number(a.id), z.taz);
    const m = owner.get(z.taz) ?? new Map<number, number>();
    m.set(Number(a.loc), (m.get(Number(a.loc)) ?? 0) + 1);
    owner.set(z.taz, m);
  }
  const byName = new Map(authorities.map((a) => [normName(a.name), a.code]));
  // settlement -> local authority (regional councils are coded by settlement in the accident file)
  const locAuth = new Map<number, number>(tableExists("localities") ? q("SELECT code, auth_code FROM localities").map((r) => [Number(r.code), Number(r.auth_code)]) : []);
  const authZones = new Map<number, number[]>();
  for (const z of zones.values()) {
    let code = byName.get(normName(z.muni));
    if (code === undefined) {
      const m = owner.get(z.taz);
      if (m) {
        const byAuth = new Map<number, number>();
        for (const [loc, c] of m) { if (!loc) continue; const au = locAuth.get(loc) ?? loc; byAuth.set(au, (byAuth.get(au) ?? 0) + c); }
        const tot = [...byAuth.values()].reduce((t, v) => t + v, 0);
        const best = [...byAuth].sort((a, b) => b[1] - a[1])[0];
        if (best && tot >= 3 && best[1] / tot >= 0.5 && authorities.some((a) => a.code === best[0])) code = best[0];
      }
    }
    if (code === undefined) continue;
    const arr = authZones.get(code); if (arr) arr.push(z.taz); else authZones.set(code, [z.taz]);
  }
  const factor = new Map<number, number>();
  for (const a of authorities) {
    const tz = authZones.get(a.code); if (!tz) continue;
    const s = tz.reduce((t, id) => t + (zones.get(id)?.pop ?? 0), 0);
    if (s > 0 && a.pop > 0) factor.set(a.code, a.pop / s);
  }
  return { zones, accZone, authZones, factor, dataYear: `${base.scenario === "base" ? "שנת בסיס" : base.scenario} ${base.year}`, stats: { accWithXY: withXY, accInZone: accZone.size } };
}
