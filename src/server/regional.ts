// Regional councils (and the "matrix" view of their settlements).
// A regional council is assembled from its settlements (CBS settlements file) plus the interurban roads inside its
// area (accidents outside settlements that fall in the traffic zones of the council).
import { db, q, q1, tableExists } from "./db.ts";
import type { ZoneIndex } from "./zones.ts";

export const isRegional = (status: string) => /מועצה אזורית/.test(status);

export function councilLocalities(code: number): { code: number; name: string; pop: number }[] {
  if (!tableExists("localities")) return [];
  return q<{ code: number; name: string; pop: number }>("SELECT code, name, pop FROM localities WHERE auth_code=? ORDER BY pop DESC", code)
    .map((r) => ({ code: Number(r.code), name: String(r.name), pop: Number(r.pop ?? 0) }));
}

/** accident rowids of a council: in its settlements, or outside any settlement within its traffic zones. */
export function councilRowids(code: number, zi: ZoneIndex | null): number[] {
  const locs = councilLocalities(code).map((l) => l.code);
  const out = new Set<number>();
  if (locs.length) for (const r of q(`SELECT rowid id FROM accidents WHERE locality IN (${locs.join(",")})`)) out.add(Number(r.id));
  const zones = new Set(zi?.authZones.get(code) ?? []);
  if (zones.size) for (const r of q("SELECT rowid id FROM accidents WHERE is_urban<>1 AND (locality IS NULL OR locality<=0)")) {
    const z = zi!.accZone.get(Number(r.id));
    if (z !== undefined && zones.has(z)) out.add(Number(r.id));
  }
  return [...out];
}

/** Fill the per-request scope table; the report then filters with `rowid IN (SELECT rid FROM temp.scope)`. */
export function fillScope(rowids: number[]) {
  db.exec("CREATE TEMP TABLE IF NOT EXISTS scope (rid INTEGER PRIMARY KEY); DELETE FROM temp.scope;");
  const ins = db.prepare("INSERT OR IGNORE INTO temp.scope VALUES (?)");
  db.exec("BEGIN");
  for (const r of rowids) ins.run(r);
  db.exec("COMMIT");
}
export const SCOPE_SQL = "rowid IN (SELECT rid FROM temp.scope) AND ? IS NOT NULL";

export interface CouncilRate { sevCasualty: number; fatal: number; fsAccidents: number; ped: number }
/** Rates per 10,000 residents per year for every regional council (settlements + interurban roads in its area). */
export function councilRates(councils: { code: number; pop: number }[], years: number[], zi: ZoneIndex | null): Record<number, CouncilRate> {
  const locAuth = new Map(q("SELECT code, auth_code FROM localities").map((r) => [Number(r.code), Number(r.auth_code)]));
  const zoneAuth = new Map<number, number>();
  for (const c of councils) for (const z of zi?.authZones.get(c.code) ?? []) zoneAuth.set(z, c.code);
  const acc = new Map<number, { k: number; s: number; fs: number; ped: number }>();
  for (const r of q(`SELECT rowid id, locality loc, is_urban u, killed k, severe s, severity_code sc, accident_type t FROM accidents WHERE year BETWEEN ? AND ? AND severity_code IN (811,812)`, years[0]!, years[years.length - 1]!)) {
    let au = locAuth.get(Number(r.loc));
    if (au === undefined && Number(r.u) !== 1 && !(Number(r.loc) > 0)) { const z = zi?.accZone.get(Number(r.id)); if (z !== undefined) au = zoneAuth.get(z); }
    if (au === undefined) continue;
    const e = acc.get(au) ?? { k: 0, s: 0, fs: 0, ped: 0 };
    e.k += Number(r.k); e.s += Number(r.s); e.fs++; if (Number(r.t) === 1369) e.ped += Number(r.k) + Number(r.s);
    acc.set(au, e);
  }
  const out: Record<number, CouncilRate> = {};
  for (const c of councils) {
    if (!c.pop) continue;
    const e = acc.get(c.code) ?? { k: 0, s: 0, fs: 0, ped: 0 }, py = c.pop * years.length;
    out[c.code] = { sevCasualty: ((e.k + e.s) / py) * 1e4, fatal: (e.k / py) * 1e4, fsAccidents: (e.fs / py) * 1e4, ped: (e.ped / py) * 1e4 };
  }
  return out;
}

/** Settlement matrix: one row per settlement + one for the interurban roads; priority by rate × volume. */
export function settlementMatrix(code: number, years: number[]) {
  const locs = councilLocalities(code);
  const ny = Math.max(1, years.length);
  const by = new Map(q(`SELECT locality l, SUM(severity_code IN (811,812)) inj, SUM(severity_code IN (811,812)) fs, SUM(CASE WHEN severity_code IN (811,812) THEN killed+severe ELSE 0 END) cas,
      SUM(severity_code IN (811,812) AND accident_type=1369) ped, SUM(severity_code IN (811,812) AND day_night=5) night
      FROM accidents WHERE rowid IN (SELECT rid FROM temp.scope) GROUP BY 1`).map((r) => [Number(r.l), r]));
  const rows = locs.map((l) => {
    const r = by.get(l.code);
    const inj = Number(r?.inj ?? 0), fs = Number(r?.fs ?? 0);
    return { code: l.code, name: l.name, pop: l.pop, injuryAccidents: inj, fsAccidents: fs, casualties: Number(r?.cas ?? 0), pedFs: Number(r?.ped ?? 0), nightFs: Number(r?.night ?? 0),
      injPer1000: l.pop >= 100 ? (inj / l.pop / ny) * 1000 : null, priority: "" as string };
  }).filter((r) => r.injuryAccidents > 0 || r.pop >= 500);
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
  const mCount = med(rows.map((r) => r.injuryAccidents)), mRate = med(rows.map((r) => r.injPer1000 ?? 0));
  for (const r of rows) {
    const hiC = r.injuryAccidents > mCount, hiR = (r.injPer1000 ?? 0) > mRate;
    r.priority = r.fsAccidents > 0 && hiC && hiR ? "גבוהה" : hiC || hiR ? "בינונית" : "נמוכה";
  }
  rows.sort((a, b) => b.fsAccidents - a.fsAccidents || b.injuryAccidents - a.injuryAccidents);
  const locSet = new Set(locs.map((l) => l.code));
  const inter = q1(`SELECT SUM(severity_code IN (811,812)) inj, SUM(severity_code IN (811,812)) fs, SUM(CASE WHEN severity_code IN (811,812) THEN killed+severe ELSE 0 END) cas,
      SUM(severity_code IN (811,812) AND accident_type=1369) ped, SUM(severity_code IN (811,812) AND day_night=5) night
      FROM accidents WHERE rowid IN (SELECT rid FROM temp.scope) AND NOT (locality IN (${[...locSet].join(",") || -1}))`)!;
  return {
    rows, settlements: locs.length,
    interurban: { injuryAccidents: Number(inter.inj ?? 0), fsAccidents: Number(inter.fs ?? 0), casualties: Number(inter.cas ?? 0), pedFs: Number(inter.ped ?? 0), nightFs: Number(inter.night ?? 0) },
    medians: { count: mCount, rate: mRate },
  };
}

/** Interurban hotspots: road numbers and road-road junctions. */
export function roadHotspots(L: string, code: number) {
  const roads = q(`SELECT road1 r, SUM(severity_code IN (811,812)) inj, SUM(severity_code IN (811,812)) fs, SUM(severity_code=811) f FROM accidents
      WHERE ${L} AND is_urban<>1 AND road1>0 GROUP BY 1 ORDER BY 3 DESC, 4 DESC LIMIT 10`, code)
    .map((r, i) => ({ rank: i + 1, road: Number(r.r), injuryAccidents: Number(r.inj), fsAccidents: Number(r.fs), fatal: Number(r.f) }));
  const junctions = q(`SELECT MIN(road1,road2) a, MAX(road1,road2) b, SUM(severity_code IN (811,812)) inj, SUM(severity_code IN (811,812)) fs, SUM(severity_code=811) f, AVG(x) x, AVG(y) y FROM accidents
      WHERE ${L} AND is_urban<>1 AND is_junction=1 AND road1>0 AND road2>0 GROUP BY 1,2 ORDER BY 3 DESC, f DESC LIMIT 10`, code)
    .map((r, i) => ({ rank: i + 1, name: `כביש ${r.a} / כביש ${r.b}`, injuryAccidents: Number(r.inj), fatalSevere: Number(r.fs), x: Number(r.x), y: Number(r.y) }));
  const total = q1(`SELECT SUM(severity_code IN (811,812)) c, SUM(severity_code IN (811,812)) fs FROM accidents WHERE ${L} AND is_urban<>1`, code)!;
  return { roads, junctions, totalInjury: Number(total.c ?? 0), totalFs: Number(total.fs ?? 0) };
}
