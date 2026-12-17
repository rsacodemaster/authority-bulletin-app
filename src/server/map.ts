// Builds the authority map: street network (GISrael) + fatal/severe accident points + leading junctions,
// projected into a 1000-unit-wide local plane so the client only has to draw paths and dots.
import { q, tableExists } from "./db.ts";
import { decodeParts, itmToWgs84 } from "./geo.ts";
import type { ZoneIndex } from "./zones.ts";
import { db } from "./db.ts";

const hasBbox = () => (db.prepare("PRAGMA table_info(gis_segments)").all() as { name: string }[]).some((c) => c.name === "minx");

const MAJOR = new Set(["Highway", "Main Road", "Major Road", "Main Circular Road", "Main Connector", "Tunnel", "Bridge", "Ramp", "Upper Ramp", "Slip Way"]);
const SECONDARY = new Set(["Secondary Road", "Complex Junction", "Urban Circular Road", "Secondary Bridge", "Connector"]);

const W = 1000;

export interface MapData {
  w: number; h: number; mpu: number; // metres per map unit
  major: string; secondary: string; minor: string;
  points: { x: number; y: number; s: "fatal" | "severe" | "light" }[];
  zones: { taz: number; d: string; cx: number; cy: number }[];
  junctions: { x: number; y: number; rank: number }[];
  pointsShown: number; pointsTotal: number; fsTotal: number;
}

export interface MapOpts { cities: number[]; accWhere: string; junctionPoints: { x: number; y: number }[] }
export function buildMap(code: number, topJunctions: number[], zi: ZoneIndex | null = null, opts?: MapOpts): MapData | { missing: string[] } {
  if (!tableExists("gis_segments")) return { missing: ["gis"] };
  const cities = opts ? opts.cities : [code];
  const rows = q<{ func: string; geom: string }>(`SELECT func, geom FROM gis_segments WHERE city IN (${cities.join(",") || -1})`);
  if (!rows.length && !opts) return { missing: ["gis: אין קטעי דרך לרשות זו"] };

  const segs = rows.map((r) => ({ func: String(r.func), parts: decodeParts(String(r.geom)) }));
  const xs: number[] = [], ys: number[] = [];
  for (const s of segs) for (const p of s.parts) for (const [x, y] of p) { xs.push(x); ys.push(y); }
  const acc = q<{ x: number; y: number; sc: number }>(
    `SELECT x, y, severity_code sc FROM accidents WHERE ${opts ? opts.accWhere : "locality=? AND is_urban=1"} AND severity_code IN (811,812) AND x>0 AND y>0`, code);
  if (opts) {
    // regional council: frame the settlements *and* the interurban accidents, then add the interurban road network in the frame
    for (const a of acc) { const [lon, lat] = itmToWgs84(Number(a.x), Number(a.y)); xs.push(lon); ys.push(lat); }
  }
  if (!xs.length) return { missing: ["gis: אין קטעי דרך לרשות זו"] };
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const pick = (a: number[], p: number) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * p)))]!;
  // Trim stray segments (enclaves, long connectors) so the map frames the built-up area.
  let x0 = pick(xs, 0.005), x1 = pick(xs, 0.995), y0 = pick(ys, 0.005), y1 = pick(ys, 0.995);
  const padX = (x1 - x0) * 0.03, padY = (y1 - y0) * 0.03;
  x0 -= padX; x1 += padX; y0 -= padY; y1 += padY;
  const cosLat = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const spanX = (x1 - x0) * cosLat, spanY = y1 - y0;
  const scale = W / spanX;
  const H = Math.round(spanY * scale);
  const proj = (lon: number, lat: number): [number, number] => [Math.round((lon - x0) * cosLat * scale), Math.round((y1 - lat) * scale)];
  const inside = (lon: number, lat: number) => lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1;
  if (opts && hasBbox()) {
    for (const r of q<{ func: string; geom: string }>(`SELECT func, geom FROM gis_segments WHERE city=0 AND maxx>=? AND minx<=? AND maxy>=? AND miny<=?`, x0, x1, y0, y1))
      segs.push({ func: String(r.func), parts: decodeParts(String(r.geom)) });
  }

  const paths = { major: [] as string[], secondary: [] as string[], minor: [] as string[] };
  for (const s of segs) {
    const bucket = MAJOR.has(s.func) ? paths.major : SECONDARY.has(s.func) ? paths.secondary : paths.minor;
    for (const part of s.parts) {
      if (part.length < 2 || !part.some(([lon, lat]) => inside(lon, lat))) continue;
      bucket.push("M" + part.map(([lon, lat]) => proj(lon, lat).join(" ")).join("L"));
    }
  }

  const points: MapData["points"] = [];
  for (const a of acc) {
    const [lon, lat] = itmToWgs84(Number(a.x), Number(a.y));
    if (!inside(lon, lat)) continue;
    const [px, py] = proj(lon, lat);
    points.push({ x: px, y: py, s: Number(a.sc) === 811 ? "fatal" : Number(a.sc) === 812 ? "severe" : "light" });
  }
  // draw light first, then severe, so fatal dots stay on top
  const order = { light: 0, severe: 1, fatal: 2 };
  points.sort((a, b) => order[a.s] - order[b.s]);

  // traffic-zone outlines (clipped to the frame by the SVG viewBox)
  const zones: MapData["zones"] = [];
  for (const id of zi?.authZones.get(code) ?? []) {
    const z = zi!.zones.get(id); if (!z) continue;
    const d = z.polys.map((poly) => poly.map((ring) => "M" + ring.map(([lon, lat]) => proj(lon!, lat!).join(" ")).join("L") + "Z").join("")).join("");
    let sx = 0, sy = 0, c = 0;
    for (const [lon, lat] of z.polys[0]![0]!) { const [px, py] = proj(lon!, lat!); sx += px; sy += py; c++; }
    zones.push({ taz: id, d, cx: Math.round(sx / c), cy: Math.round(sy / c) });
  }

  const junctions: MapData["junctions"] = [];
  opts?.junctionPoints.forEach((p, i) => {
    if (!(p.x > 0)) return;
    const [lon, lat] = itmToWgs84(p.x, p.y);
    if (!inside(lon, lat)) return;
    const [px, py] = proj(lon, lat);
    junctions.push({ x: px, y: py, rank: i + 1 });
  });
  topJunctions.forEach((j, i) => {
    const r = q<{ x: number; y: number }>("SELECT AVG(x) x, AVG(y) y FROM accidents WHERE locality=? AND urban_junction=? AND x>0 AND y>0", code, j)[0];
    if (!r || r.x === null) return;
    const [lon, lat] = itmToWgs84(Number(r.x), Number(r.y));
    if (!inside(lon, lat)) return;
    const [px, py] = proj(lon, lat);
    junctions.push({ x: px, y: py, rank: i + 1 });
  });

  return {
    w: W, h: H, mpu: (spanX * 111320) / W, major: paths.major.join(""), secondary: paths.secondary.join(""), minor: paths.minor.join(""),
    points, junctions, zones,
    pointsShown: points.filter((p) => p.s !== "light").length, pointsTotal: acc.filter((a) => Number(a.sc) !== 813).length,
    fsTotal: Number(q<{ v: number }>(`SELECT COUNT(*) v FROM accidents WHERE ${opts ? opts.accWhere : "locality=? AND is_urban=1"} AND severity_code IN (811,812)`, code)[0]?.v ?? 0),
  };
}
