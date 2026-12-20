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
const SH = 1020; // height of the street map frame

export interface MapData {
  w: number; h: number; mpu: number; // metres per map unit
  major: string; secondary: string; minor: string;
  points: { x: number; y: number; s: "fatal" | "severe" | "light" }[];
  zones: { taz: number; d: string; cx: number; cy: number }[];
  junctions: { x: number; y: number; rank: number }[];
  pointsShown: number; pointsTotal: number; fsTotal: number;
  /** Street-map extras (full-page map): the network around the city, street-name labels and neighbouring place names. */
  base?: StreetBase;
}
export interface StreetBase {
  nb: { major: string; secondary: string; minor: string };
  /** industrial areas (GISrael IS_CTY, TYPE 33/34): of this city, and of the neighbouring ones, as closed SVG paths */
  ind: string; indNb: string;
  labels: { x: number; y: number; a: number; t: string }[];
  places: { x: number; y: number; t: string }[];
}

export interface MapOpts { cities: number[]; accWhere: string; junctionPoints: { x: number; y: number }[] }
/** Frame (lon/lat) and page-area height of a close-up street map, e.g. one traffic zone of a big city. */
export interface ZoneFrame { x0: number; x1: number; y0: number; y1: number; sh: number }
export function buildMap(code: number, topJunctions: number[], zi: ZoneIndex | null = null, opts?: MapOpts, street = false, zf?: ZoneFrame): MapData | { missing: string[] } {
  if (!tableExists("gis_segments")) return { missing: ["gis"] };
  const cities = opts ? opts.cities : [code];
  const rows = q<{ func: string; geom: string; street: number }>(`SELECT func, street, geom FROM gis_segments WHERE city IN (${cities.join(",") || -1})`);
  if (!rows.length && !opts) return { missing: ["gis: אין קטעי דרך לרשות זו"] };

  const segs = rows.map((r) => ({ func: String(r.func), street: Number(r.street), parts: decodeParts(String(r.geom)) }));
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
  if (street && !opts) {
    // dedicated full-page map: a wider frame so that neighbouring cities and the roads around the city show, fitted to a near-square page area
    // (a close-up of one traffic zone uses the zone's own frame instead)
    if (zf) { x0 = zf.x0; x1 = zf.x1; y0 = zf.y0; y1 = zf.y1; }
    const c0 = Math.cos((((y0 + y1) / 2) * Math.PI) / 180), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let sx = (x1 - x0) * c0 * (zf ? 1.12 : 1.3), sy = (y1 - y0) * (zf ? 1.12 : 1.3);
    const ratio = W / (zf?.sh ?? SH);
    if (sx / sy > ratio) sy = sx / ratio; else sx = sy * ratio;
    x0 = cx - sx / c0 / 2; x1 = cx + sx / c0 / 2; y0 = cy - sy / 2; y1 = cy + sy / 2;
  }
  const cosLat = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const spanX = (x1 - x0) * cosLat, spanY = y1 - y0;
  const scale = W / spanX;
  const H = Math.round(spanY * scale);
  const proj = (lon: number, lat: number): [number, number] => [Math.round((lon - x0) * cosLat * scale), Math.round((y1 - lat) * scale)];
  const inside = (lon: number, lat: number) => lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1;
  if (opts && hasBbox()) {
    for (const r of q<{ func: string; geom: string }>(`SELECT func, geom FROM gis_segments WHERE city=0 AND maxx>=? AND minx<=? AND maxy>=? AND miny<=?`, x0, x1, y0, y1))
      segs.push({ func: String(r.func), street: 0, parts: decodeParts(String(r.geom)) });
  }

  const raw = { major: [] as Pt[][], secondary: [] as Pt[][], minor: [] as Pt[][] };
  for (const s of segs) {
    const bucket = MAJOR.has(s.func) ? raw.major : SECONDARY.has(s.func) ? raw.secondary : raw.minor;
    for (const part of s.parts) {
      if (part.length < 2 || !part.some(([lon, lat]) => inside(lon, lat))) continue;
      const pts = projPart(part, proj);
      if (pts.length > 1) bucket.push(pts);
    }
  }
  const paths = { major: finishPaths(raw.major), secondary: finishPaths(raw.secondary), minor: finishPaths(raw.minor) };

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

  const base = street && !opts ? streetBase(code, segs, { x0, x1, y0, y1 }, proj, inside) : undefined;
  return {
    w: W, h: H, mpu: (spanX * 111320) / W, major: paths.major.join(""), secondary: paths.secondary.join(""), minor: paths.minor.join(""),
    points, junctions, zones, base,
    pointsShown: points.filter((p) => p.s !== "light").length, pointsTotal: acc.filter((a) => Number(a.sc) !== 813).length,
    fsTotal: Number(q<{ v: number }>(`SELECT COUNT(*) v FROM accidents WHERE ${opts ? opts.accWhere : "locality=? AND is_urban=1"} AND severity_code IN (811,812)`, code)[0]?.v ?? 0),
  };
}

type Pt = [number, number];

/** Projects a polyline and drops repeated points. */
function projPart(part: Pt[], proj: (lon: number, lat: number) => Pt): Pt[] {
  const pts: Pt[] = [];
  for (const [lon, lat] of part) { const p = proj(lon, lat); const l = pts[pts.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) pts.push(p); }
  return pts;
}

/** Thins a polyline (Douglas-Peucker, 0.6 of 1000 units: invisible in print) and writes it as an SVG path. */
function thinPath(pts: Pt[], eps = 0.6): string {
  if (pts.length < 2) return "";
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = pts[i]!, [bx, by] = pts[j]!, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let md = 0, mi = -1;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = pts[k]!;
      const d = len ? Math.abs(dy * (px - ax) - dx * (py - ay)) / len : Math.hypot(px - ax, py - ay);
      if (d > md) { md = d; mi = k; }
    }
    if (mi >= 0 && md > eps) { keep[mi] = 1; stack.push([i, mi], [mi, j]); }
  }
  const out = pts.filter((_, i) => keep[i]);
  return out.length < 2 || (out.length === 2 && out[0]![0] === out[1]![0] && out[0]![1] === out[1]![1]) ? "" : "M" + out.map((p) => p.join(" ")).join("L");
}

/** Joins the street segments that meet end to end, thins them and returns SVG paths: far fewer sub-paths and points in the PDF. */
const finishPaths = (parts: Pt[][]): string[] => chain(parts).map((p) => thinPath(p)).filter(Boolean);
const polyLen = (p: Pt[]) => p.reduce((t, c, i) => (i ? t + Math.hypot(c[0] - p[i - 1]![0], c[1] - p[i - 1]![1]) : 0), 0);

/** Joins polylines that share an end point (the GIS splits a street into many short segments). */
function chain(parts: Pt[][]): Pt[][] {
  const out: Pt[][] = [];
  const byEnd = new Map<string, Pt[]>();
  const key = (p: Pt) => p[0] + "_" + p[1];
  for (const part of parts) {
    let cur = part.slice();
    for (let again = true; again;) {
      again = false;
      for (const [end, other] of [[key(cur[0]!), "start"], [key(cur[cur.length - 1]!), "end"]] as const) {
        const m = byEnd.get(end);
        if (m && m !== cur) {
          byEnd.delete(key(m[0]!)); byEnd.delete(key(m[m.length - 1]!));
          const ms = key(m[0]!) === end, ce = other === "end";
          const a = ce ? cur : cur.slice().reverse(), b = ms ? m : m.slice().reverse();
          cur = a.concat(b.slice(1)); again = true; break;
        }
      }
    }
    byEnd.set(key(cur[0]!), cur); byEnd.set(key(cur[cur.length - 1]!), cur);
    out.push(cur);
  }
  return [...new Set([...byEnd.values()])];
}

/** The network around the city, street-name labels for the longest named streets and the names of the neighbouring cities. */
function streetBase(code: number, own: { func: string; street: number; parts: [number, number][][] }[], f: { x0: number; x1: number; y0: number; y1: number },
  proj: (lon: number, lat: number) => [number, number], inside: (lon: number, lat: number) => boolean): StreetBase {
  const nbRaw = { major: [] as Pt[][], secondary: [] as Pt[][], minor: [] as Pt[][] };
  const cen = new Map<number, { x: number; y: number; n: number }>();
  const pathOf = (part: [number, number][]) => {
    return thinPath(projPart(part, proj));
  };
  if (hasBbox()) {
    for (const r of q<{ city: number; func: string; geom: string }>(`SELECT city, func, geom FROM gis_segments WHERE city<>? AND maxx>=? AND minx<=? AND maxy>=? AND miny<=?`, code, f.x0, f.x1, f.y0, f.y1)) {
      const fn = String(r.func), bucket = MAJOR.has(fn) ? nbRaw.major : SECONDARY.has(fn) ? nbRaw.secondary : nbRaw.minor;
      for (const part of decodeParts(String(r.geom))) {
        if (part.length < 2 || !part.some(([lon, lat]) => inside(lon, lat))) continue;
        const pts = projPart(part, proj);
        if (pts.length < 2) continue;
        bucket.push(pts);
        const c = Number(r.city);
        if (c > 0) {
          const [mx, my] = proj(part[part.length >> 1]![0], part[part.length >> 1]![1]);
          const e = cen.get(c) ?? cen.set(c, { x: 0, y: 0, n: 0 }).get(c)!;
          e.x += mx; e.y += my; e.n++;
        }
      }
    }
  }
  const nb = { major: finishPaths(nbRaw.major), secondary: finishPaths(nbRaw.secondary), minor: finishPaths(nbRaw.minor).filter((d) => d.length >= 14) };
  const ind: string[] = [], indNb: string[] = [];
  if (tableExists("built_up")) {
    for (const r of q<{ city: number; geom: string }>("SELECT city, geom FROM built_up WHERE type IN (33,34) AND maxx>=? AND minx<=? AND maxy>=? AND miny<=?", f.x0, f.x1, f.y0, f.y1)) {
      for (const ring of decodeParts(String(r.geom))) {
        const d = pathOf(ring);
        if (d) (Number(r.city) === code ? ind : indNb).push(d + "Z");
      }
    }
  }
  const places: StreetBase["places"] = [];
  const big = [...cen.entries()].filter(([, e]) => e.n >= 80).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
  if (big.length) {
    const names = new Map(q<{ code: number; name: string }>(`SELECT code, name FROM localities WHERE code IN (${big.map(([c]) => c).join(",")})`).map((r) => [Number(r.code), String(r.name)]));
    for (const [c, e] of big) {
      const x = e.x / e.n, y = e.y / e.n, t = names.get(c);
      if (t && x > 70 && x < W - 70 && y > 40 && y < SH - 40) places.push({ x: Math.round(x), y: Math.round(y), t });
    }
  }

  // street names: join each named street's segments, keep the longest, label along the middle of the chain
  const nameOf = new Map(q<{ street_code: number; name: string }>("SELECT street_code, name FROM streets WHERE locality=?", code).map((r) => [Number(r.street_code), String(r.name)]));
  // research-division rule: a street is named only when it had at least 4 accidents with casualties (2021-2025), at most 5 names per map
  const cnt = new Map(q<{ s: number; c: number }>("SELECT street1 s, COUNT(*) c FROM accidents WHERE locality=? AND is_urban=1 AND street1>0 AND severity_code IN (811,812,813) GROUP BY street1", code).map((r) => [Number(r.s), Number(r.c)]));
  const byStreet = new Map<number, Pt[][]>();
  for (const s of own) {
    if (!s.street || !nameOf.has(s.street) || (cnt.get(s.street) ?? 0) < 4) continue;
    for (const part of s.parts) {
      const pts: Pt[] = []; let last = "";
      for (const [lon, lat] of part) { const p = proj(lon, lat); const k = p.join(" "); if (k !== last) { pts.push(p); last = k; } }
      if (pts.length >= 2) (byStreet.get(s.street) ?? byStreet.set(s.street, []).get(s.street)!).push(pts);
    }
  }
  const cand: { t: string; pts: Pt[]; len: number; n: number }[] = [];
  for (const [st, parts] of byStreet) {
    const best = chain(parts).map((p) => ({ p, len: polyLen(p) })).sort((a, b) => b.len - a.len)[0];
    if (best) cand.push({ t: nameOf.get(st)!, pts: best.p, len: best.len, n: cnt.get(st) ?? 0 });
  }
  cand.sort((a, b) => b.n - a.n || b.len - a.len);
  const labels: StreetBase["labels"] = [], seen = new Set<string>();
  for (const c of cand) {
    if (labels.length >= 5) break;
    const width = [...c.t].length * 9.5;
    if (c.len < width * 0.6 || seen.has(c.t)) continue;
    // point and direction at half the chain length
    let acc = 0, mid: Pt = c.pts[0]!, dir: Pt = [1, 0];
    for (let i = 1; i < c.pts.length; i++) {
      const a = c.pts[i - 1]!, b = c.pts[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + l >= c.len / 2) { const u = (c.len / 2 - acc) / (l || 1); mid = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; dir = [b[0] - a[0], b[1] - a[1]]; break; }
      acc += l;
    }
    let ang = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang < -90) ang += 180;
    if (labels.some((l) => Math.hypot(l.x - mid[0], l.y - mid[1]) < 75)) continue;
    if (mid[0] < 30 || mid[0] > W - 30 || mid[1] < 20 || mid[1] > SH - 20) continue;
    seen.add(c.t);
    labels.push({ x: Math.round(mid[0]), y: Math.round(mid[1]), a: Math.round(ang), t: c.t });
  }
  return { nb: { major: nb.major.join(""), secondary: nb.secondary.join(""), minor: nb.minor.join("") }, ind: ind.join(""), indNb: indNb.join(""), labels, places };
}
