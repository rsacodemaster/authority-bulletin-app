// Builds the bulletin data for one authority from the SQLite tables.
// Every section degrades gracefully: if a source is missing the section carries `missing: [...]`.
import { db, ident, q, q1, tableExists } from "./db.ts";
import { buildMap } from "./map.ts";
import { buildZoneIndex, mainSector, SECTOR_LABEL, type ZoneIndex } from "./zones.ts";
import { itmToWgs84 } from "./geo.ts";
import { AGE_BANDS, bandCounts, microAnalysis, recommendations } from "./insights.ts";
import { linkPersons, personsSection } from "./persons.ts";
import { sfSection } from "./superfile.ts";
import { councilLocalities, councilRates, councilRowids, fillScope, isRegional, roadHotspots, SCOPE_SQL, settlementMatrix } from "./regional.ts";

const PHYS = "physical_demographics";

/** Resolve a (long, flattened) column name by regex; cached per DB state. */
const colCache = new Map<string, string | null>();
export function resetColumnCache() { colCache.clear(); }
function col(re: RegExp, table = PHYS): string | null {
  const key = table + re.source;
  if (colCache.has(key)) return colCache.get(key)!;
  const names = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  const hit = names.find((n) => re.test(n)) ?? null;
  colCache.set(key, hit);
  return hit;
}

const C = {
  code: () => col(/\| סמל הרשות$/),
  district: () => col(/\| מחוז$/),
  status: () => col(/\| מעמד מוניציפלי$/),
  area: () => col(/\| שטח \(קמ"ר\)$/),
  density: () => col(/צפיפות אוכלוסייה/),
  pop: () => col(/\| סה"כ אוכלוסייה בסוף השנה$/),
  jewsOthers: () => col(/יהודים ואחרים \(אחוזים/),
  jews: () => col(/\| יהודים \(אחוזים מתוך יהודים/),
  muslims: () => col(/מוסלמים \(אחוזים/),
  christians: () => col(/נוצרים \(אחוזים/),
  druze: () => col(/דרוזים \(אחוזים/),
  males: () => col(/\| סה"כ גברים בסוף השנה$/),
  growth: () => col(/אחוז גידול האוכלוסייה לעומת השנה הקודמת$/),
  socio: () => col(/מדד חברתי-כלכלי \| 2021 \| אשכול/),
  periph: () => col(/מדד פריפריאליות \| 2020 \| אשכול/),
  vehicles: () => col(/תחבורה \| יוני 2025 \| כלי רכב מנועיים סה"כ/),
};

const AGE_LABELS = ["0-4", "5-9", "10-14", "15-19", "20-29", "30-44", "45-59", "60-64", "65+"] as const;
const AGE_RE: RegExp[] = [
  /אחוז באוכלוסייה בסוף השנה \| בני 4-0$/, /^דמוגרפיה \| 2024-25 \| בני 9-5$/, /^דמוגרפיה \| 2024-25 \| בני 14-10$/,
  /^דמוגרפיה \| 2024-25 \| בני 19-15$/, /^דמוגרפיה \| 2024-25 \| בני 29-20$/, /^דמוגרפיה \| 2024-25 \| בני 44-30$/,
  /^דמוגרפיה \| 2024-25 \| בני 59-45$/, /^דמוגרפיה \| 2024-25 \| בני 64-60$/, /^דמוגרפיה \| 2024-25 \| בני 65 ומעלה$/,
];

type Num = number | null;
const n = (v: unknown): Num => (typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : null);

export interface AuthorityRow {
  code: number; name: string; status: string; district: string; pop: number; jewsOthersPct: Num;
}

let authCache: AuthorityRow[] | null = null;
/** Memoise expensive national computations; invalidated whenever any data source is (re)loaded. */
let memoVersion = "";
const memoStore = new Map<string, unknown>();
function memo<T>(key: string, fn: () => T): T {
  const v = String(q1<{ v: string | null }>("SELECT group_concat(uploaded_at) v FROM data_sources")?.v ?? "");
  if (v !== memoVersion) { memoStore.clear(); memoVersion = v; authCache = null; colCache.clear(); }
  if (!memoStore.has(key)) memoStore.set(key, fn());
  return memoStore.get(key) as T;
}
export function resetReportCaches() { authCache = null; colCache.clear(); memoStore.clear(); memoVersion = ""; }

export function listAuthorities(): AuthorityRow[] {
  if (authCache) return authCache;
  if (!tableExists(PHYS)) return [];
  const c = C.code(), d = C.district(), s = C.status(), p = C.pop(), j = C.jewsOthers();
  if (!c) return [];
  const rows = q(`SELECT ${ident("שם הרשות")} AS name, ${ident(c)} AS code, ${d ? ident(d) : "NULL"} AS district,
      ${s ? ident(s) : "NULL"} AS status, ${p ? ident(p) : "NULL"} AS pop, ${j ? ident(j) : "NULL"} AS j
      FROM ${PHYS} WHERE row_type='authority' ORDER BY 1`);
  authCache = rows.map((r) => ({
    code: Number(r.code), name: String(r.name).trim(), status: String(r.status ?? "").trim(),
    district: String(r.district ?? "").trim(), pop: n(r.pop) ?? 0, jewsOthersPct: n(r.j),
  }));
  return authCache;
}

const isLocalOrCity = (a: AuthorityRow) => /עירי|מועצה מקומית/.test(a.status);

/** Population of a locality in a year (population_by_year if loaded, else the authority's latest figure). */
function popFn(): (code: number, year: number) => number {
  const byYear = new Map<string, number>();
  if (tableExists("population_by_year"))
    for (const r of q("SELECT locality, year, population FROM population_by_year")) byYear.set(`${r.locality}/${r.year}`, Number(r.population));
  const latest = new Map(listAuthorities().map((a) => [a.code, a.pop]));
  return (code, year) => byYear.get(`${code}/${year}`) ?? latest.get(code) ?? 0;
}

const SEV = { fatal: 811, severe: 812, light: 813 };
const FS = `severity_code IN (811,812)`;

// Jewish / non-Jewish population bands, same as the CBS "צורת יישוב" (dictionary table 81)
const BANDS: [number, number, string][] = [
  [500000, Infinity, "500,000 ומעלה"], [200000, 499999, "200,000–499,999"], [100000, 199999, "100,000–199,999"],
  [50000, 99999, "50,000–99,999"], [20000, 49999, "20,000–49,999"], [10000, 19999, "10,000–19,999"],
  [5000, 9999, "5,000–9,999"], [2000, 4999, "2,000–4,999"], [0, 1999, "עד 2,000"],
];
/** Central authority file (RASHUYOT_PR): yearly population, population for per-10,000 rates and the comparison group. */
interface MasterRow { pops: (number | null)[]; pop10k: number; groupCode: number; groupName: string; arabic: boolean }
function masterMap(): Map<number, MasterRow> {
  return memo("authority_master", () => {
    const m = new Map<number, MasterRow>();
    if (!tableExists("authority_master")) return m;
    for (const r of q("SELECT * FROM authority_master"))
      m.set(Number(r.authority_code), { pops: [2021, 2022, 2023, 2024, 2025].map((y) => n(r[`pop_${y}`])), pop10k: Number(r.pop_10k), groupCode: Number(r.group_code), groupName: String(r.group_name), arabic: Number(r.translate_ar) === 1 });
    return m;
  });
}
function peerKey(a: AuthorityRow): { key: string; label: string } {
  const mg = masterMap().get(a.code);
  if (mg) return { key: `G${mg.groupCode}`, label: mg.groupName };
  const jewish = (a.jewsOthersPct ?? 100) >= 50;
  const band = BANDS.find(([lo, hi]) => a.pop >= lo && a.pop <= hi) ?? BANDS[BANDS.length - 1]!;
  return { key: `${jewish ? "J" : "A"}${band[0]}`, label: `יישובים ${jewish ? "יהודיים" : "לא יהודיים"} ${band[2]} תושבים` };
}

interface Rates { [code: number]: { sevCasualty: number; fatal: number; fsAccidents: number; ped: number } }
function computeRates(years: number[]): Rates {
  const pop = popFn();
  const rows = q(`SELECT locality, year, SUM(killed) k, SUM(severe) s,
      SUM(CASE WHEN ${FS} THEN 1 ELSE 0 END) fs,
      SUM(CASE WHEN accident_type=1369 THEN killed+severe ELSE 0 END) ped
      FROM accidents WHERE is_urban=1 AND year BETWEEN ? AND ? GROUP BY locality, year`, years[0]!, years[years.length - 1]!);
  // killed / severely injured persons from the person-level file (more accurate than the accident table, #167)
  const sfKs = tableExists("sf_persons") ? new Map(q(`SELECT loc, SUM(inj_sev='הרוג') k, SUM(inj_sev='פצוע קשה') s FROM sf_persons WHERE year BETWEEN ? AND ? GROUP BY loc`, years[0]!, years[years.length - 1]!).map((r) => [Number(r.loc), r])) : null;
  const acc = new Map<number, { k: number; s: number; fs: number; ped: number; popSum: number }>();
  for (const r of rows) {
    const code = Number(r.locality);
    const a = acc.get(code) ?? { k: 0, s: 0, fs: 0, ped: 0, popSum: 0 };
    a.k += Number(r.k); a.s += Number(r.s); a.fs += Number(r.fs); a.ped += Number(r.ped);
    acc.set(code, a);
  }
  const sfFs = tableExists("sf_persons") ? new Map(q(`SELECT loc, COUNT(DISTINCT CASE WHEN acc_sev IN ('קטלנית','קשה') THEN acc END) c FROM sf_persons WHERE year BETWEEN ? AND ? GROUP BY loc`, years[0]!, years[years.length - 1]!).map((r) => [Number(r.loc), Number(r.c)])) : null;
  if (sfKs) for (const [code, r] of sfKs) { const a = acc.get(code); if (a) { a.k = Number(r.k); a.s = Number(r.s); if (sfFs?.has(code)) a.fs = sfFs.get(code)!; } }
  const out: Rates = {};
  for (const au of listAuthorities()) {
    if (!isLocalOrCity(au)) continue;
    const mr = masterMap().get(au.code);
    // With the central file the denominator is its 5-year average (or the active years) times the number of years the rate covers.
    const popSum = mr ? mr.pop10k * years.filter((y) => { const v = mr.pops[y - 2021]; return v !== undefined ? v !== null : true; }).length : years.reduce((t, y) => t + pop(au.code, y), 0);
    if (!popSum) continue;
    const a = acc.get(au.code) ?? { k: 0, s: 0, fs: 0, ped: 0, popSum: 0 };
    out[au.code] = {
      sevCasualty: ((a.k + a.s) / popSum) * 1e4, fatal: (a.k / popSum) * 1e4,
      fsAccidents: (a.fs / popSum) * 1e4, ped: (a.ped / popSum) * 1e4,
    };
  }
  return out;
}

const rankOf = (vals: Map<number, number>, code: number) => {
  const v = vals.get(code);
  if (v === undefined) return null;
  let r = 1;
  for (const x of vals.values()) if (x < v - 1e-12) r++;
  return { rank: r, of: vals.size };
};

function streetName(locality: number, code: number): string {
  if (tableExists("streets")) {
    const r = q1<{ name: string }>("SELECT name FROM streets WHERE locality=? AND street_code=? LIMIT 1", locality, code);
    if (r) return r.name.trim();
  }
  return `רחוב קוד ${code}`;
}


const hasColumn = (table: string, c: string) => tableExists(table) && (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((x) => x.name === c);

/** Junction type of an accident: roundabout (≤35 m from the MoT roundabout layer), signalised (accident file or MoT layer ≤35 m), other. */
type JType = "signal" | "roundabout" | "other";
function infraIndex() {
  return memo("infra", () => {
    const grid = new Map<string, { kind: string; x: number; y: number }[]>();
    if (!tableExists("infra_points")) return null;
    for (const p of q<{ kind: string; x: number; y: number }>("SELECT kind, x, y FROM infra_points")) {
      const k = `${Math.floor(p.x / 100)}/${Math.floor(p.y / 100)}`;
      const a = grid.get(k); if (a) a.push(p); else grid.set(k, [p]);
    }
    return grid;
  });
}
function near(kind: string, x: number, y: number, r = 35): boolean {
  const g = infraIndex(); if (!g || !(x > 0)) return false;
  const gx = Math.floor(x / 100), gy = Math.floor(y / 100);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
    for (const p of g.get(`${gx + i}/${gy + j}`) ?? []) if (p.kind === kind && Math.hypot(p.x - x, p.y - y) <= r) return true;
  return false;
}
function junctionType(a: { x: unknown; y: unknown; tl: unknown }): JType {
  const x = Number(a.x), y = Number(a.y);
  if (near("roundabout", x, y)) return "roundabout";
  if (Number(a.tl) === 1 || near("signal", x, y)) return "signal";
  return "other";
}
function junctionTypeShares(where: string, ...p: (string | number)[]) {
  const c = { signal: 0, roundabout: 0, other: 0 };
  for (const a of q<{ x: unknown; y: unknown; tl: unknown }>(`SELECT x, y, traffic_lights tl FROM accidents WHERE ${where}`, ...p)) c[junctionType(a)]++;
  const t = c.signal + c.roundabout + c.other;
  const pc = (v: number) => (t ? (v / t) * 100 : null);
  return { total: t, counts: c, pct: { signal: pc(c.signal), roundabout: pc(c.roundabout), other: pc(c.other) } };
}
const zoneIndex = (): ZoneIndex | null => memo("zoneIndex", () => buildZoneIndex(listAuthorities()));

/** High-commuting flag (#126). Share of killed + severely injured people injured in the authority who live elsewhere (person-level
 *  file, residence known). Flag = share at or above the 75th percentile (top quartile) of all authorities with at least MIN_KNOWN
 *  such casualties; authorities below that sample size are not flagged. Computed once per data version over all authorities. */
const HC_MIN_KNOWN = 20;
function commutingStats(): { thresholdPct: number | null; byCode: Map<number, { known: number; outsidePct: number }> } {
  return memo("commutingStats", () => {
    const byCode = new Map<number, { known: number; outsidePct: number }>();
    if (!tableExists("sf_persons")) return { thresholdPct: null, byCode };
    const rows = q("SELECT loc, res, COUNT(*) c FROM sf_persons WHERE inj_sev IN ('הרוג','פצוע קשה') AND res IS NOT NULL AND res>0 GROUP BY loc, res");
    for (const a of listAuthorities()) {
      const locs = new Set(isRegional(a.status) && tableExists("localities") ? councilLocalities(a.code).map((l) => l.code) : [a.code]);
      let known = 0, outside = 0;
      for (const r of rows) if (locs.has(Number(r.loc))) { known += Number(r.c); if (!locs.has(Number(r.res))) outside += Number(r.c); }
      if (known >= HC_MIN_KNOWN) byCode.set(a.code, { known, outsidePct: (outside / known) * 100 });
    }
    const v = [...byCode.values()].map((x) => x.outsidePct).sort((x, y) => x - y);
    return { thresholdPct: v.length ? v[Math.min(v.length - 1, Math.ceil(v.length * 0.75) - 1)]! : null, byCode };
  });
}

const SOURCE_NOTE = "נתוני המשטרה והלמ״ס אשר עובדו על ידי הרלב״ד";

export function buildReport(code: number) {
  const missing: string[] = [];
  const auths = listAuthorities();
  const au = auths.find((a) => a.code === code);
  if (!au) return null;
  const warnings: string[] = [];
  const has = (t: string, id: string) => { const ok = tableExists(t); if (!ok) missing.push(id); return ok; };
  const hasAcc = has("accidents", "accidents");
  const hasHatzav = has("hatzav", "hatzav");
  if (!tableExists("streets")) warnings.push("לא נטענה רשימת רחובות: שמות רחובות וצמתים מוצגים כקודים.");
  if (tableExists("gis_segments") && !tableExists("street_stats")) warnings.push("שכבת הרחובות נטענה בגרסה ישנה של המערכת: כדי לחשב אורכי רחובות (תאונות ל־1,000 מ׳), מהירות מותרת ונתיבים, טענו שוב את ISR_STR.geojson בלשונית הגדרות.");
  if (!tableExists("population_by_year")) warnings.push("לא נטענה אוכלוסייה לפי שנה: שיעורים מחושבים לפי האוכלוסייה העדכנית של הרשות בכל השנים.");
  const regional = isRegional(au.status) && tableExists("localities");
  if (isRegional(au.status) && !regional) warnings.push("מועצה אזורית: כדי להרכיב את המועצה מהיישובים שלה ולכלול את הדרכים הבין־עירוניות בשטחה, טענו את קובץ היישובים (bycode) בלשונית הגדרות. עד אז הנתונים חלקיים.");
  if (!regional && au.pop < 10000) warnings.push("רשות קטנה: מספרי התאונות קטנים והשיעורים תנודתיים. מומלץ להתמקד בסיכומי חמש השנים ובמוקדים.");

  const pop = popFn();
  const years = hasAcc ? (q<{ y: number }>("SELECT DISTINCT year y FROM accidents WHERE year IS NOT NULL ORDER BY 1").map((r) => Number(r.y))) : [];
  const lastYear = years[years.length - 1] ?? 0;

  // ---------- profile ----------
  const physRow = (c: number | null, where: string, ...p: (string | number)[]) =>
    c ? n(q1(`SELECT ${ident(c as unknown as string)} v FROM ${PHYS} WHERE ${where}`, ...p)?.v) : null;
  void physRow;
  const get = (colName: string | null, rowWhere: string, ...p: (string | number)[]): Num | string => {
    if (!colName) return null;
    const r = q1(`SELECT ${ident(colName)} v FROM ${PHYS} WHERE ${rowWhere}`, ...p);
    const v = r?.v;
    return typeof v === "number" ? v : typeof v === "string" ? v : null;
  };
  const byCode = `row_type='authority' AND ${ident(C.code() ?? "x")}=?`;
  const national = `row_type='aggregate' AND ${ident("שם הרשות")} LIKE 'כלל ארצי%'`;
  let ages: { label: string; authority: Num; national: Num }[] = AGE_RE.map((re, i) => {
    const cn = col(re);
    return { label: AGE_LABELS[i]!, authority: n(get(cn, byCode, code)), national: n(get(cn, national)) };
  });
  let agesSource = "קובץ הרשויות המקומיות";
  if (tableExists("pop_bands")) {
    // unified bands incl. 65–74 and 75+ (CBS single-year-of-age file)
    const locs = regional ? councilLocalities(code).map((l) => l.code) : [code];
    const B = AGE_BANDS.map((_, i) => `SUM(b${i}) b${i}`).join(", ");
    const a = q1(`SELECT SUM(total) t, ${B} FROM pop_bands WHERE sa='סה"כ' AND locality IN (${locs.join(",") || -1})`)!;
    const nat = memo("popBandsNat", () => q1(`SELECT SUM(total) t, ${B} FROM pop_bands WHERE sa='סה"כ'`)!);
    if (Number(a.t) > 0) {
      ages = AGE_BANDS.map(([, , label], i) => ({ label, authority: (Number(a[`b${i}`]) / Number(a.t)) * 100, national: (Number(nat[`b${i}`]) / Number(nat.t)) * 100 }));
      agesSource = "הלמ״ס, אוכלוסייה לפי גיל בודד";
    }
  }
  const religion = {
    jewsOthers: n(get(C.jewsOthers(), byCode, code)), jews: n(get(C.jews(), byCode, code)),
    muslims: n(get(C.muslims(), byCode, code)), christians: n(get(C.christians(), byCode, code)), druze: n(get(C.druze(), byCode, code)),
  };
  const males = n(get(C.males(), byCode, code));
  const vehicles = n(get(C.vehicles(), byCode, code));
  // religion as a share of ALL residents: Jews / others (Jews-and-others minus Jews) / Muslims / Christians / Druze
  const jo = religion.jewsOthers, share = (v: Num, base: Num) => (v === null || base === null ? null : (v / 100) * base);
  const nonJo = jo === null ? null : 100 - jo;
  const relShares = {
    jews: share(religion.jews, jo), others: jo !== null && religion.jews !== null ? jo - (religion.jews / 100) * jo : null,
    muslims: share(religion.muslims, nonJo), christians: share(religion.christians, nonJo), druze: share(religion.druze, nonJo),
  };
  // land use (2020), commuting (labour-force survey) and 2020-2024 migration balance
  const landTot = n(get(col(/סך כל שטח השיפוט \| בקמ"ר$/), byCode, code)), builtPct = n(get(col(/שטח בנוי \| אחוז מסך כל שטח שיפוט$/), byCode, code));
  const industryKm2 = n(get(col(/\| תעשייה \| שטח בקמ"ר$/), byCode, code)), residentialKm2 = n(get(col(/\| מגורים \| שטח בקמ"ר$/), byCode, code));
  const labCode = col(/סמל הרשות$/, "labor_expenditure_surveys"), labCom = col(/יוממות \| אחוז מועסקים מחוץ ליישוב המגורים/, "labor_expenditure_surveys");
  const commutersPct = tableExists("labor_expenditure_surveys") && labCode && labCom
    ? n(q1(`SELECT ${ident(labCom)} v FROM labor_expenditure_surveys WHERE row_type='authority' AND ${ident(labCode)}=?`, code)?.v) : null;
  const commutersNat = tableExists("labor_expenditure_surveys") && labCom
    ? n(q1(`SELECT ${ident(labCom)} v FROM labor_expenditure_surveys WHERE row_type='aggregate' AND ${ident("שם הרשות")} LIKE 'כלל ארצי%'`)?.v) : null;
  const migration = n(get(col(/מאזן הגירה ביישוב סה"כ$/), byCode, code));
  const profile = {
    population: au.pop, areaKm2: n(get(C.area(), byCode, code)), density: n(get(C.density(), byCode, code)),
    growthPct: n(get(C.growth(), byCode, code)), socioCluster: n(get(C.socio(), byCode, code)), peripheryCluster: n(get(C.periph(), byCode, code)),
    vehicles, vehiclesPer1000: vehicles && au.pop ? (vehicles / au.pop) * 1000 : null,
    malePct: males && au.pop ? (males / au.pop) * 100 : null, religion, relShares, ages, agesSource,
    land: { totalKm2: landTot, builtPct, builtKm2: landTot !== null && builtPct !== null ? (landTot * builtPct) / 100 : null, industryKm2, residentialKm2 },
    commutersPct, commutersNat, migration, migrationPct: migration !== null && au.pop ? (migration / au.pop) * 100 : null,
    settlements: regional ? councilLocalities(code).length : null,
  };

  // ---------- accidents & casualties ----------
  let accidents: unknown = { missing: ["accidents"] };
  let casualties: unknown = { missing: ["accidents"] };
  let hotspots: unknown = { missing: ["accidents"] };
  let road: unknown = { missing: ["accidents"] };
  let pedestrians: unknown = { missing: ["accidents"] };
  let peers: unknown = { missing: ["accidents"] };
  let ranking: unknown = { missing: ["accidents"] };
  let comparisonNotes: unknown = null;
  let map: unknown = { missing: ["accidents"] };
  let smap: unknown = null;
  let jCodes: number[] = [];

  const avgPopAll = years.reduce((t, y) => t + pop(code, y), 0);
  let L = "locality=? AND is_urban=1";
  const NAT = regional ? "1=1" : "is_urban=1"; // national comparison: all roads for regional councils, urban roads otherwise
  if (hasAcc && regional) { fillScope(councilRowids(code, zoneIndex())); L = SCOPE_SQL; }
  if (hasAcc && years.length) {
    const byYear = years.map((y) => {
      const r = q1(`SELECT SUM(severity_code=811) f, SUM(severity_code=812) s, SUM(severity_code=813) l,
         SUM(killed) k, SUM(severe) sv, SUM(light_inj) li FROM accidents WHERE ${L} AND year=?`, code, y)!;
      // killed and severely injured persons come from the person-level file (urban roads only) when it is loaded: it is the more accurate
      // count; the accident table lags behind for the latest months (#167). Regional councils (all roads) keep the accident table.
      const sf = !regional && tableExists("sf_persons") ? q1(`SELECT SUM(inj_sev='הרוג') k, SUM(inj_sev='פצוע קשה') s FROM sf_persons WHERE loc=? AND year=?`, code, y) : null;
      // fatal / severe accident counts likewise (distinct accidents of the person-level file): Tel Aviv 2025 has 194 severe accidents there
      // against 188 in the lagging accident table (#167)
      const sfAcc = sf ? q1(`SELECT COUNT(DISTINCT CASE WHEN acc_sev='קטלנית' THEN acc END) f, COUNT(DISTINCT CASE WHEN acc_sev='קשה' THEN acc END) s FROM sf_persons WHERE loc=? AND year=?`, code, y) : null;
      return { year: y, fatal: sfAcc ? n(sfAcc.f) ?? 0 : n(r.f) ?? 0, severe: sfAcc ? n(sfAcc.s) ?? 0 : n(r.s) ?? 0, light: n(r.l) ?? 0, killed: sf ? n(sf.k) ?? 0 : n(r.k) ?? 0, severeInjured: sf ? n(sf.s) ?? 0 : n(r.sv) ?? 0, lightInjured: n(r.li) ?? 0 };
    });
    const tot = (k: "fatal" | "severe" | "light" | "killed" | "severeInjured" | "lightInjured") => byYear.reduce((t, r) => t + r[k], 0);
    const junc = q(`SELECT severity_code sc, is_junction j, COUNT(*) c FROM accidents WHERE ${L} AND ${FS} GROUP BY 1,2`, code);
    const jc = (sc: number, j: number) => n(junc.find((r) => Number(r.sc) === sc && Number(r.j) === j)?.c) ?? 0;
    const natJ = q1(`SELECT SUM(is_junction=1) j, COUNT(*) t FROM accidents WHERE ${NAT} AND ${FS}`)!;
    const dark = q1(`SELECT SUM(day_night=5) d, COUNT(*) t FROM accidents WHERE ${L} AND ${FS}`, code)!;
    const fsTot = tot("fatal") + tot("severe");
    const prevAvg = byYear.slice(0, -1).reduce((t, r) => t + r.fatal + r.severe, 0) / Math.max(1, byYear.length - 1);
    accidents = {
      years, byYear, totals: { fatal: tot("fatal"), severe: tot("severe"), light: tot("light") },
      lastYear: byYear[byYear.length - 1], prevYearsAvgFS: prevAvg,
      junction: { fatal: { at: jc(SEV.fatal, 1), notAt: jc(SEV.fatal, 0) }, severe: { at: jc(SEV.severe, 1), notAt: jc(SEV.severe, 0) },
        sharePct: fsTot ? ((jc(SEV.fatal, 1) + jc(SEV.severe, 1)) / fsTot) * 100 : null, nationalSharePct: n(natJ.t) ? (Number(natJ.j) / Number(natJ.t)) * 100 : null },
      darkPct: n(dark.t) ? (Number(dark.d) / Number(dark.t)) * 100 : null,
      junctionTypes: tableExists("infra_points") ? {
        authority: junctionTypeShares(`${L} AND ${FS} AND is_junction=1`, code),
        national: memo("jtNat" + NAT, () => junctionTypeShares(`${NAT} AND ${FS} AND is_junction=1`)),
      } : null,
    };

    // casualty rates vs national urban roads
    // denominator: the population of the year (sum of the 257 authorities in the central authority file); the CBS national
    // row (one year only) is the fallback
    const natPopFixed = n(q1(`SELECT ${ident(C.pop() ?? "x")} v FROM ${PHYS} WHERE ${national}`)?.v) ?? 0;
    const natPopOf = (y: number) => (tableExists("authority_master") && hasColumn("authority_master", `pop_${y}`) ? n(q1(`SELECT SUM(pop_${y}) v FROM authority_master`)?.v) : null) || natPopFixed;
    const natRows = !regional && tableExists("sf_persons") ? q(`SELECT year, COUNT(*) c FROM sf_persons WHERE inj_sev IN ('הרוג','פצוע קשה') GROUP BY year`) : q(`SELECT year, SUM(killed+severe) c FROM accidents WHERE ${NAT} GROUP BY year`);
    const rate = years.map((y, i) => {
      const nat = n(natRows.find((r) => Number(r.year) === y)?.c) ?? 0;
      const b = byYear[i]!;
      return { year: y, authority: pop(code, y) ? ((b.killed + b.severeInjured) / pop(code, y)) * 1e4 : null, national: natPopOf(y) ? (nat / natPopOf(y)) * 1e4 : null };
    });
    const sumAuth = tot("killed") + tot("severeInjured");
    const avgRate = avgPopAll ? (sumAuth / avgPopAll) * 1e4 : null;
    const natAvg = rate.reduce((t, r) => t + (r.national ?? 0), 0) / rate.length;
    const lastB = byYear[byYear.length - 1]!;
    const prevCas = byYear.slice(0, -1).reduce((t, r) => t + r.killed + r.severeInjured, 0) / Math.max(1, byYear.length - 1);
    casualties = {
      byYear, rate, avgRate, nationalAvgRate: natAvg, vsNationalPct: avgRate && natAvg ? (avgRate / natAvg - 1) * 100 : null,
      totals: { killed: tot("killed"), severeInjured: tot("severeInjured"), lightInjured: tot("lightInjured") },
      // light injuries over ALL years of the report (#39); last.lightInjured is the last year only
      // source: the person-level file (matches the injured-persons list: Yavne 99); the accident table's light_inj column gives 100
      // regional councils: same scope as the killed/severe totals above (all roads in the council area, accident table)
      light5: !regional && tableExists("sf_persons") ? n(q1(`SELECT COUNT(*) v FROM sf_persons WHERE inj_sev='פצוע קל' AND year IN (${years.map(Number).join(",")}) AND loc=?`, code)?.v) ?? 0 : tot("lightInjured"),
      last: { killed: lastB.killed, severeInjured: lastB.severeInjured, lightInjured: lastB.lightInjured },
      prevYearsAvgCasualties: prevCas,
    };

    // hotspots – streets ranked by fatal/severe accidents per 1,000 m of street (street length from the GIS layer)
    const roadsHot = regional ? roadHotspots(L, code) : null;
    const TOP = 10;
    // Street length: from the street-length file (street_lengths) when loaded, else from the GIS layer (street_stats).
    // Speed, lanes and main/secondary share always come from the GIS layer.
    const hasFile = tableExists("street_lengths");
    const hasLen = tableExists("street_stats") || hasFile;
    const lenOf = new Map<number, { length_m: number; speed: number | null; lanes: number | null; main_share: number | null; oneway_m: number }>();
    if (tableExists("street_stats")) for (const r of q("SELECT street, length_m, speed, lanes, main_share, oneway_m FROM street_stats WHERE city=?", code))
      lenOf.set(Number(r.street), { length_m: Number(r.length_m), speed: n(r.speed), lanes: n(r.lanes), main_share: n(r.main_share), oneway_m: Number(r.oneway_m ?? 0) });
    const fileLen = new Map<number, number>();
    if (hasFile) for (const r of q("SELECT street, length_m FROM street_lengths WHERE city=?", code)) fileLen.set(Number(r.street), Number(r.length_m));
    const lengthSource = { fromFile: 0, fallback: 0, none: 0 };
    const streets = q(`SELECT street1 s, COUNT(*) c, SUM(severity_code=811) f FROM accidents WHERE ${L} AND ${FS} AND is_junction=0 AND street1>0 GROUP BY 1 ORDER BY 2 DESC`, code);
    const alongTotal = n(q1(`SELECT COUNT(*) c FROM accidents WHERE ${L} AND ${FS} AND is_junction=0`, code)?.c) ?? 0;
    const allInj = new Map(q(`SELECT street1 s, COUNT(*) c FROM accidents WHERE ${L} AND ${FS} AND is_junction=0 AND street1>0 GROUP BY 1`, code).map((r) => [Number(r.s), Number(r.c)]));
    const MIN_ACC = 2;
    const streetRows = streets.map((r) => {
      const st = Number(r.s), g = lenOf.get(st), fl = fileLen.get(st);
      const lenM = fl !== undefined && fl > 0 ? fl : g && g.length_m > 0 ? g.length_m : null;
      const lenSrc = fl !== undefined && fl > 0 ? "file" : lenM !== null ? "gis" : null;
      const l = g ? { ...g, length_m: lenM ?? g.length_m } : lenM !== null ? { length_m: lenM, speed: null, lanes: null, main_share: null, oneway_m: 0 } : undefined;
      const km = lenM !== null ? lenM / 1000 : null;
      return {
        lenSrc, code: st, name: streetName(code, st), count: Number(r.c), fatal: Number(r.f), injuryAccidents: allInj.get(st) ?? Number(r.c),
        pct: alongTotal ? (Number(r.c) / alongTotal) * 100 : 0,
        lengthM: l?.length_m ?? null, per1000m: km ? Number(r.c) / km : null,
        speed: l?.speed ?? null, lanes: l?.lanes ?? null, kind: l?.main_share === null || l?.main_share === undefined ? null : l.main_share >= 0.5 ? "ראשי" : "משני",
        oneWay: g ? g.oneway_m >= g.length_m * 0.5 && !(fl !== undefined && fl > 0 && fl < 0.75 * g.length_m) : null, // file much shorter than GIS = divided boulevard missed by the dual detection
      };
    });
    const ranked = hasLen
      ? streetRows.filter((r) => r.count >= MIN_ACC && r.per1000m !== null).sort((a, b) => b.per1000m! - a.per1000m! || b.count - a.count)
      : streetRows;
    const topStreets = ranked.slice(0, TOP).map((r, i) => ({ rank: i + 1, ...r }));
    for (const r of topStreets) { if (r.lenSrc === "file") lengthSource.fromFile++; else if (r.lenSrc === "gis") lengthSource.fallback++; else lengthSource.none++; } // the streets shown
    const topSum = topStreets.reduce((t, r) => t + r.count, 0);
    const assigned = streets.reduce((t, r) => t + Number(r.c), 0);
    const jn = q(`SELECT urban_junction j, COUNT(*) c, SUM(severity_code=811) f, AVG(x) x, AVG(y) y, MAX(traffic_lights=1) tl FROM accidents WHERE ${L} AND ${FS} AND is_junction=1 AND urban_junction>0 GROUP BY 1 ORDER BY 2 DESC, 3 DESC`, code);
    const jnTotal = n(q1(`SELECT COUNT(*) c FROM accidents WHERE ${L} AND ${FS} AND is_junction=1`, code)?.c) ?? 0;
    const junctionName = (j: number) => {
      const pairs = new Map<string, number>();
      for (const r of q(`SELECT street1 a, street2 b, COUNT(*) c FROM accidents WHERE locality=? AND urban_junction=? AND street1>0 AND street2>0 GROUP BY 1,2`, code, j)) {
        const lo = Math.min(Number(r.a), Number(r.b)), hi = Math.max(Number(r.a), Number(r.b));
        if (lo !== hi) pairs.set(`${lo}/${hi}`, (pairs.get(`${lo}/${hi}`) ?? 0) + Number(r.c));
      }
      const best = [...pairs].sort((x, y) => y[1] - x[1])[0];
      if (!best) return `צומת קוד ${j}`;
      const [lo, hi] = best[0].split("/").map(Number) as [number, number];
      return `${streetName(code, lo)} / ${streetName(code, hi)}`;
    };
    const JLABEL: Record<JType, string> = { signal: "מרומזר", roundabout: "מעגל תנועה", other: "לא מרומזר" };
    const topJ = jn.slice(0, TOP).map((r, i) => ({
      rank: i + 1, code: Number(r.j), name: junctionName(Number(r.j)), injuryAccidents: Number(r.c), fatalSevere: Number(r.c), fatal: Number(r.f),
      type: tableExists("infra_points") || Number(r.tl) === 1 ? JLABEL[junctionType({ x: r.x, y: r.y, tl: r.tl })] : null,
    }));
    hotspots = {
      streets: { top: topStreets, others: assigned - topSum, otherStreetCount: Math.max(0, streets.length - topStreets.length), unassigned: alongTotal - assigned, total: alongTotal,
        rankedBy: hasLen ? "per1000m" : "count", minAccidents: MIN_ACC, candidates: streets.length,
        lengthSource: { ...lengthSource, file: hasFile } },
      junctions: { top: topJ, total: jnTotal, assigned: jn.reduce((t, r) => t + Number(r.c), 0), count: jn.length },
      streetNamesLoaded: tableExists("streets"), streetLengthsLoaded: hasLen,
    };
    if (regional) {
      const locs = councilLocalities(code);
      hotspots = { regional: true, roads: roadsHot, streetNamesLoaded: tableExists("streets"), streetLengthsLoaded: false };
      map = buildMap(code, [], zoneIndex(), { cities: locs.map((l) => l.code), accWhere: L, junctionPoints: roadsHot!.junctions.map((j) => ({ x: j.x, y: j.y })) });
    } else { jCodes = topJ.map((j) => j.code); map = buildMap(code, topJ.map((j) => j.code), zoneIndex()); smap = buildMap(code, topJ.map((j) => j.code), zoneIndex(), undefined, true); }

    // road features: speed, road type, darkness & lighting vs national urban
    // accidents on roads "up to 50" (speed code 1) whose street is posted at 30 or less (STR_SPEED_KPH, street_speed)
    const S30 = tableExists("street_speed")
      ? "SUM(speed_code=1 AND EXISTS (SELECT 1 FROM street_speed ss WHERE ss.city=accidents.locality AND ss.street=accidents.street1 AND ss.speed<=30))" : "0";
    const feat = (where: string, ...p: (string | number)[]) => q1(`SELECT
        SUM(speed_code>0) sk, ${S30} s30, SUM(speed_code>=2) s60, SUM(speed_code=2) s60only, SUM(speed_code>=3) s70,
        SUM(multi_route>0 OR single_route IN (1,2,3)) rk, SUM(multi_route>0) rm, SUM(multi_route=0 AND single_route=1) r1, SUM(multi_route=0 AND single_route IN (2,3)) r2,
        SUM(day_night=5) dk, SUM(day_night=5 AND light=1242) lw, COUNT(*) t
        FROM accidents WHERE ${FS} AND ${where}`, ...p)!;
    const fa = feat(L, code), fn = memo("featNat" + NAT, () => feat(NAT));
    const pct = (a: unknown, b: unknown) => (n(b) ? (Number(a) / Number(b)) * 100 : null);
    road = {
      speed: { known: n(fa.sk) ?? 0, split: { a: [pct(fa.s30, fa.sk), pct(Number(fa.sk) - Number(fa.s60) - Number(fa.s30), fa.sk), pct(fa.s60only, fa.sk), pct(fa.s70, fa.sk)], b: [pct(fn.s30, fn.sk), pct(Number(fn.sk) - Number(fn.s60) - Number(fn.s30), fn.sk), pct(fn.s60only, fn.sk), pct(fn.s70, fn.sk)] }, over60Pct: pct(fa.s60, fa.sk), nationalOver60Pct: pct(fn.s60, fn.sk), upTo50Pct: pct(Number(fa.sk) - Number(fa.s60), fa.sk), nationalUpTo50Pct: pct(Number(fn.sk) - Number(fn.s60), fn.sk) },
      roadType: { known: n(fa.rk) ?? 0, multiPct: pct(fa.rm, fa.rk), twoWayPct: pct(fa.r2, fa.rk), oneWayPct: pct(fa.r1, fa.rk), national: { multiPct: pct(fn.rm, fn.rk), twoWayPct: pct(fn.r2, fn.rk), oneWayPct: pct(fn.r1, fn.rk) } },
      dark: { count: n(fa.dk) ?? 0, pct: pct(fa.dk, fa.t), nationalPct: pct(fn.dk, fn.t), lightingWorked: n(fa.lw) ?? 0, lightingUnknown: (n(fa.dk) ?? 0) - (n(fa.lw) ?? 0) },
      total: n(fa.t) ?? 0,
      network: (() => {
        // posted speed along the street network (GISrael), length-weighted; double lines count half
        if (!hasColumn("gis_segments", "len")) return null;
        const cityList = regional ? councilLocalities(code).map((l) => l.code).join(",") || "-1" : String(code);
        const rows = q(`SELECT CASE WHEN speed IS NULL OR speed<=0 THEN 'u' WHEN speed<=30 THEN '30' WHEN speed<=40 THEN '40' WHEN speed<=50 THEN '50' ELSE '60' END b,
            SUM(CASE WHEN dual=1 THEN len/2.0 ELSE len END) m FROM gis_segments WHERE city IN (${cityList}) GROUP BY 1`);
        const m = (b: string) => n(rows.find((r) => r.b === b)?.m) ?? 0;
        const known = m("30") + m("40") + m("50") + m("60");
        if (!known) return null;
        const lanes = q(`SELECT CASE WHEN lanes IS NULL THEN 'u' WHEN lanes<=1 THEN '1' WHEN lanes=2 THEN '2' ELSE '3' END b,
            SUM(CASE WHEN dual=1 THEN len/2.0 ELSE len END) m FROM gis_segments WHERE city IN (${cityList}) GROUP BY 1`);
        const lm = (b: string) => n(lanes.find((r) => r.b === b)?.m) ?? 0;
        const lk = lm("1") + lm("2") + lm("3");
        // national reference: the whole street network of the layer (all localities), same rules
        const nat = memo("netNat", () => {
          const rs = q(`SELECT CASE WHEN speed IS NULL OR speed<=0 THEN 'u' WHEN speed<=30 THEN '30' WHEN speed<=40 THEN '40' WHEN speed<=50 THEN '50' ELSE '60' END b,
              SUM(CASE WHEN dual=1 THEN len/2.0 ELSE len END) m FROM gis_segments WHERE city>0 GROUP BY 1`);
          const ls = q(`SELECT CASE WHEN lanes IS NULL THEN 'u' WHEN lanes<=1 THEN '1' WHEN lanes=2 THEN '2' ELSE '3' END b,
              SUM(CASE WHEN dual=1 THEN len/2.0 ELSE len END) m FROM gis_segments WHERE city>0 GROUP BY 1`);
          const g = (arr: Record<string, unknown>[], b: string) => n(arr.find((r) => r.b === b)?.m) ?? 0;
          const k = g(rs, "30") + g(rs, "40") + g(rs, "50") + g(rs, "60"), lk2 = g(ls, "1") + g(ls, "2") + g(ls, "3");
          return {
            speed: k ? { s30: (g(rs, "30") / k) * 100, s40: (g(rs, "40") / k) * 100, s50: (g(rs, "50") / k) * 100, s60: (g(rs, "60") / k) * 100 } : null,
            lanes: lk2 ? { l1: (g(ls, "1") / lk2) * 100, l2: (g(ls, "2") / lk2) * 100, l3: (g(ls, "3") / lk2) * 100 } : null,
          };
        });
        // totalKm stays on the same (GIS, divided roads counted once) base as the speed/lane percentages shown beside it;
        // the street-length file is used only for per-street lengths (hotspots).
        const gisTotal = known + m("u"), totalM = gisTotal;
        return {
          totalKm: totalM / 1000, knownPct: (known / gisTotal) * 100,
          speedPct: { s30: (m("30") / known) * 100, s40: (m("40") / known) * 100, s50: (m("50") / known) * 100, s60: (m("60") / known) * 100 },
          lanesPct: lk ? { l1: (lm("1") / lk) * 100, l2: (lm("2") / lk) * 100, l3: (lm("3") / lk) * 100 } : null,
          speedPctNat: nat.speed, lanesPctNat: nat.lanes,
          // lane markings exist only on part of the network (mostly junction approaches and arterials): share of the total length
          lanesKnownPct: (lk / (known + m("u"))) * 100,
        };
      })(),
    };

    // pedestrians (accident_type 1369 = pedestrian hit)
    const P = `${L} AND ${FS} AND accident_type=1369`;
    // counted per person from the person-level file when it is loaded: the accident table sums every severely injured person of an accident
    // in which a pedestrian was hit (passengers too) and lags behind for the latest months (Yavne 2025: 10 against 11) (#166)
    const pByYear = years.map((y) => {
      if (tableExists("sf_persons")) {
        const r = q1(`SELECT SUM(inj_sev='הרוג') k, SUM(inj_sev='פצוע קשה') s FROM sf_persons WHERE loc IN (${(regional ? councilLocalities(code).map((l) => l.code) : [code]).join(",")}) AND year=? AND road_user='הולך רגל'`, y)!;
        return { year: y, killed: n(r.k) ?? 0, severe: n(r.s) ?? 0 };
      }
      const r = q1(`SELECT SUM(killed) k, SUM(severe) s FROM accidents WHERE ${P} AND year=?`, code, y)!;
      return { year: y, killed: n(r.k) ?? 0, severe: n(r.s) ?? 0 };
    });
    const pc = q1(`SELECT COUNT(*) c, SUM(cross_point IN (3,4)) atc, SUM(cross_point IN (1,2)) notc, SUM(is_junction=1) j,
        SUM(cross_type IN (1,2)) dart, SUM(cross_type IN (1,2,3,4)) crossedKnown FROM accidents WHERE ${P}`, code)!;
    const pn = q1(`SELECT COUNT(*) c, SUM(cross_point IN (3,4)) atc, SUM(cross_point IN (1,2)) notc FROM accidents WHERE is_urban=1 AND ${FS} AND accident_type=1369`)!;
    const allFs = n(q1(`SELECT COUNT(*) c FROM accidents WHERE ${L} AND ${FS}`, code)?.c) ?? 0;
    const allFsNat = n(q1(`SELECT COUNT(*) c FROM accidents WHERE is_urban=1 AND ${FS}`)?.c) ?? 0;
    const knownC = Number(pc.atc ?? 0) + Number(pc.notc ?? 0);
    const knownN = Number(pn.atc ?? 0) + Number(pn.notc ?? 0);
    pedestrians = {
      byYear: pByYear, accidents: n(pc.c) ?? 0, sharePct: pct(pc.c, allFs), nationalSharePct: pct(pn.c, allFsNat),
      crossing: { known: knownC, atPct: knownC ? (Number(pc.atc) / knownC) * 100 : null, notAtPct: knownC ? (Number(pc.notc) / knownC) * 100 : null,
        nationalAtPct: knownN ? (Number(pn.atc) / knownN) * 100 : null, nationalNotAtPct: knownN ? (Number(pn.notc) / knownN) * 100 : null },
      junctionPct: pct(pc.j, pc.c), dartedPct: pct(pc.dart, pc.crossedKnown),
      totals: { killed: pByYear.reduce((t, r) => t + r.killed, 0), severe: pByYear.reduce((t, r) => t + r.severe, 0) },
      location: (() => {
        // where the pedestrian was hit (Cross_Point_Code): crossing with/without signal, near junction, road section, near roundabout
        const loc = (where: string, ...p: (string | number)[]) => {
          const r = q1(`SELECT SUM(cross_point=3) c3, SUM(cross_point=4) c4, SUM(cross_point=1) c1, SUM(cross_point=2) c2, SUM(cross_point=5) c5, SUM(cross_point=6) c6
              FROM accidents WHERE ${where}`, ...p)!;
          const v = [Number(r.c3 ?? 0), Number(r.c4 ?? 0), Number(r.c1 ?? 0), Number(r.c2 ?? 0), Number(r.c5 ?? 0), Number(r.c6 ?? 0)];
          const t = v.reduce((a, b) => a + b, 0);
          return { known: t, pct: v.map((x) => (t ? (x / t) * 100 : null)) };
        };
        const a = loc(P, code), nat = memo("pedLocNat", () => loc(`is_urban=1 AND ${FS} AND accident_type=1369`));
        const labels = ["במעבר חצייה ללא רמזור", "במעבר חצייה עם רמזור", "לא במעבר חצייה, ליד צומת", "לא במעבר חצייה, לא ליד צומת", "בקטע דרך", "סמוך למעגל תנועה"];
        return { known: a.known, rows: labels.map((label, i) => ({ label, a: a.pct[i] ?? null, b: nat.pct[i] ?? null })) };
      })(),
      dayNight: (() => {
        const r = q1(`SELECT SUM(day_night=1) d, SUM(day_night=5) nn FROM accidents WHERE ${P}`, code)!;
        const rn = memo("pedDNNat", () => q1(`SELECT SUM(day_night=1) d, SUM(day_night=5) nn FROM accidents WHERE is_urban=1 AND ${FS} AND accident_type=1369`)!);
        const t = Number(r.d ?? 0) + Number(r.nn ?? 0), tn = Number(rn.d ?? 0) + Number(rn.nn ?? 0);
        return { day: Number(r.d ?? 0), night: Number(r.nn ?? 0), nightPct: t ? (Number(r.nn) / t) * 100 : null, nationalNightPct: tn ? (Number(rn.nn) / tn) * 100 : null };
      })(),
      crossingLighting: (() => {
        // night-time pedestrian accidents at a crosswalk: was there working lighting?
        const r = q1(`SELECT COUNT(*) t, SUM(light IN (1242,1246)) ok, SUM(light IN (1243,1247)) broken, SUM(light IN (1244,1248)) none
            FROM accidents WHERE ${P} AND day_night=5 AND cross_point IN (3,4)`, code)!;
        const t = Number(r.t ?? 0), ok = Number(r.ok ?? 0), broken = Number(r.broken ?? 0), none = Number(r.none ?? 0);
        return { total: t, worked: ok, notWorking: broken, noLighting: none, unknown: t - ok - broken - none };
      })(),
    };

    // peers + ranking
    const councils = auths.filter((a) => isRegional(a.status));
    const useMaster = masterMap().size > 0;
    // With the central authority file the national ranking covers all 257 authorities (cities, local councils and regional councils together)
    // and comparison groups come from the file; without it: local authorities and regional councils are ranked separately as before.
    const rates: Rates = useMaster
      ? memo(`arates:${years.join(",")}`, () => ({ ...computeRates(years), ...councilRates(councils.map((c) => ({ code: c.code, pop: masterMap().get(c.code)?.pop10k ?? c.pop })), years, zoneIndex()) }))
      : regional ? memo(`crates:${years.join(",")}`, () => councilRates(councils, years, zoneIndex()))
      : memo(`rates:${years.join(",")}`, () => computeRates(years));
    const peer = !useMaster && regional ? { key: "regional", label: "מועצות אזוריות" } : peerKey(au);
    const peerAuths = !useMaster && regional ? councils.filter((a) => rates[a.code]) : auths.filter((a) => (useMaster || isLocalOrCity(a)) && peerKey(a).key === peer.key && rates[a.code]);
    const metric = (f: (r: Rates[number]) => number, set: AuthorityRow[]) => new Map(set.map((a) => [a.code, f(rates[a.code]!)]));
    const allAuths = useMaster ? auths.filter((a) => rates[a.code]) : regional ? peerAuths : auths.filter((a) => isLocalOrCity(a) && rates[a.code]);
    const sevMap = metric((r) => r.sevCasualty, peerAuths);
    const members = peerAuths.map((a) => ({ code: a.code, name: a.name, population: a.pop, rate: rates[a.code]!.sevCasualty })).sort((a, b) => a.rate - b.rate);
    const groupAvg = (f: (r: Rates[number]) => number) => peerAuths.reduce((t, a) => t + f(rates[a.code]!), 0) / Math.max(1, peerAuths.length);
    const rk = rankOf(sevMap, code);
    peers = {
      groupLabel: peer.label, size: peerAuths.length, members, rank: rk?.rank ?? null, rankOf: rk?.of ?? null,
      groupAvg: groupAvg((r) => r.sevCasualty), value: rates[code]?.sevCasualty ?? null,
      pctVsGroup: rates[code] ? (rates[code]!.sevCasualty / groupAvg((r) => r.sevCasualty) - 1) * 100 : null,
      note: useMaster ? "קבוצת ההשוואה: צורת הרשות לפי קובץ הרשויות הארצי (מגזר וגודל, לפי חלוקת הלמ״ס; הגודל לפי אוכלוסיית סוף 2025)."
        + (regional ? " במועצות אזוריות נספרות התאונות ביישובי המועצה ובדרכים הבין־עירוניות שבשטחה (לפי אזורי התנועה)." : "")
        : regional ? "קבוצת ההשוואה: כל המועצות האזוריות. התאונות ביישובי המועצה ובדרכים הבין־עירוניות שבשטחה (לפי אזורי התנועה)."
        : "קבוצת ההשוואה: אותו מגזר (יהודי / לא יהודי) ואותה קבוצת גודל, לפי חלוקת הלמ״ס. ללא מועצות אזוריות.",
    };

    // Notes shown in boxes on the comparison pages (from the central authority file's methodology sheet)
    if (useMaster && tableExists("authority_notes")) {
      const NOTES = q("SELECT kind, key, name_he, category, text FROM authority_notes WHERE kind IN ('method','exception')");
      const memberCodes = new Set(peerAuths.map((a) => a.code));
      const exc = NOTES.filter((x) => x.kind === "exception").map((x) => ({ code: Number(x.key), name: String(x.name_he), kind: String(x.category), text: String(x.text) }));
      const method = (k: number) => String(NOTES.find((x) => x.kind === "method" && Number(x.key) === k)?.text ?? "");
      comparisonNotes = {
        groupLabel: peer.label,
        own: exc.filter((x) => x.code === code),
        inGroup: exc.filter((x) => x.code !== code && memberCodes.has(x.code)),
        sizeAnchor: method(2), tenK: method(7),
        source: "הלמ״ס",
      };
    }

    const quartile = (rank: number, of: number) => { const p = rank / of; return p <= 0.25 ? "green" : p <= 0.5 ? "lightgreen" : p <= 0.75 ? "orange" : "red"; };
    const row = (id: string, label: string, unit: string, f: (r: Rates[number]) => number) => {
      const natMap = metric(f, allAuths), peerMap = metric(f, peerAuths);
      const nat = rankOf(natMap, code), grp = rankOf(peerMap, code);
      return {
        id, label, unit, value: rates[code] ? f(rates[code]!) : null, groupAvg: groupAvg(f),
        groupRank: grp?.rank ?? null, groupOf: grp?.of ?? null, nationalRank: nat?.rank ?? null, nationalOf: nat?.of ?? null,
        quartile: nat ? quartile(nat.rank, nat.of) : null,
      };
    };
    ranking = {
      severity: [
        row("sevCasualty", "הרוגים ופצועים קשה", "ל־10,000 תושבים בשנה", (r) => r.sevCasualty),
        row("fatal", "הרוגים", "ל־10,000 תושבים בשנה", (r) => r.fatal),
        row("fsAccidents", "תאונות קטלניות וקשות", "ל־10,000 תושבים בשנה", (r) => r.fsAccidents),
        row("ped", "הרוגים ופצועים קשה בפגיעה בהולכי רגל", "ל־10,000 תושבים בשנה", (r) => r.ped),
      ],
      nationalSetSize: allAuths.length,
      note: useMaster ? "הדירוג כולל את 257 הרשויות המקומיות: עיריות, מועצות מקומיות ומועצות אזוריות. 1 = השיעור הנמוך ביותר. במועצות אזוריות נכללות גם תאונות בדרכים בין־עירוניות בשטחן, ולכן ההשוואה בינן לבין ערים היא לכיוון בלבד."
        : regional ? "הדירוג בין המועצות האזוריות. 1 = השיעור הנמוך ביותר." : "הדירוג כולל עיריות ומועצות מקומיות בלבד. 1 = השיעור הנמוך ביותר.",
    };
  }


  // ---------- traffic zones (national model TAZ) ----------
  let zones: unknown = { missing: ["taz_zones", "taz_data"].filter((t) => !tableExists(t)) };
  const zi = hasAcc && !regional ? zoneIndex() : null;
  if (zi) {
    const ids = zi.authZones.get(code) ?? [];
    const factor = zi.factor.get(code) ?? 1;
    const acc = q<{ id: number; sc: number; k: number; s: number; t: number }>(
      `SELECT rowid id, severity_code sc, killed k, severe s, accident_type t FROM accidents WHERE locality=? AND is_urban=1 AND x>0`, code);
    const per = new Map<number, { inj: number; fs: number; cas: number; ped: number }>();
    let outside = 0;
    for (const a of acc) {
      const z = zi.accZone.get(Number(a.id));
      if (z === undefined || !ids.includes(z)) { if (Number(a.sc) === 811 || Number(a.sc) === 812) outside++; continue; }
      const e = per.get(z) ?? { inj: 0, fs: 0, cas: 0, ped: 0 };
      if (Number(a.sc) === 811 || Number(a.sc) === 812) { e.inj++; e.fs++; e.cas += Number(a.k) + Number(a.s); if (Number(a.t) === 1369) e.ped++; }
      per.set(z, e);
    }
    const ny = Math.max(1, years.length);
    const rows = ids.map((id) => {
      const z = zi.zones.get(id)!, e = per.get(id) ?? { inj: 0, fs: 0, cas: 0, ped: 0 };
      const pop = z.pop * factor, sector = mainSector(z);
      return {
        taz: id, name: z.descr, pop, emp: z.emp, sector, sectorLabel: SECTOR_LABEL[sector], age65Pct: z.pop ? (z.age65 / z.pop) * 100 : null,
        injuryAccidents: e.inj, fsAccidents: e.fs, casualties: e.cas, pedFs: e.ped,
        injPer1000: pop >= 300 ? (e.inj / pop / ny) * 1000 : null, fsPer10k: pop >= 300 ? (e.fs / pop / ny) * 1e4 : null,
      };
    }).sort((a, b) => b.injuryAccidents - a.injuryAccidents);
    const bySector = (["general", "haredi", "arab", "mixed", "none"] as const).map((sec) => {
      const rs = rows.filter((r) => r.sector === sec);
      const pop = rs.reduce((t, r) => t + r.pop, 0), inj = rs.reduce((t, r) => t + r.injuryAccidents, 0), fs = rs.reduce((t, r) => t + r.fsAccidents, 0);
      return { sector: sec, label: SECTOR_LABEL[sec], zones: rs.length, pop, injuryAccidents: inj, fsAccidents: fs,
        injPer1000: pop ? (inj / pop / ny) * 1000 : null, fsPer10k: pop ? (fs / pop / ny) * 1e4 : null };
    }).filter((x) => x.zones > 0);
    const totalInj = rows.reduce((t, r) => t + r.injuryAccidents, 0);
    zones = {
      count: ids.length, factor, dataYear: zi.dataYear, rows, bySector, outside, totalInjury: totalInj,
      applicable: ids.length >= 5,
      calibrationWarning: factor < 0.8 || factor > 1.25,
      note: `אזורי תנועה של המודל הארצי (נתיבי ישראל, גרסה 0.90). אוכלוסיית האזורים: ${zi.dataYear}, מכוילת לאוכלוסיית הרשות לפי הלמ״ס (מקדם ${factor.toFixed(2)}). אוכלוסייה עיקרית: מגזר של 60% ומעלה מתושבי האזור.`,
    };
  }

  // Big cities: the full-city map is too busy, so close-ups of the traffic zones with the most fatal and severe accidents follow it (#156).
  {
    const sm = smap as { missing?: unknown; base?: unknown; pointsShown?: number; sectors?: unknown } | null, zz = zones as { rows?: { taz: number; name: string; fsAccidents: number }[]; applicable?: boolean };
    if (zi && sm && !sm.missing && sm.base && (sm.pointsShown ?? 0) >= 250 && au.pop <= 100000 && zz.applicable && zz.rows) {
      const top = [...zz.rows].sort((a, b) => b.fsAccidents - a.fsAccidents).slice(0, 4).filter((x) => x.fsAccidents >= 5);
      const out: unknown[] = [];
      // frame each close-up on the accidents of the zone (the zone polygon may reach into the sea or the neighbouring city)
      const pts = new Map<number, [number, number][]>();
      for (const e of q<{ id: number; x: number; y: number }>(`SELECT rowid id, x, y FROM accidents WHERE locality=? AND is_urban=1 AND severity_code IN (811,812) AND x>0 AND y>0`, code)) {
        const tz = zi.accZone.get(Number(e.id)); if (tz === undefined) continue;
        (pts.get(tz) ?? pts.set(tz, []).get(tz)!).push(itmToWgs84(Number(e.x), Number(e.y)));
      }
      for (const t of top) {
        const ps = pts.get(t.taz); if (!ps?.length) continue;
        const lo = ps.map((q) => q[0]).sort((u, v) => u - v), la = ps.map((q) => q[1]).sort((u, v) => u - v);
        const [a, c, b, d] = [lo[0]!, lo[lo.length - 1]!, la[0]!, la[la.length - 1]!];
        const padX = Math.max((c - a) * 0.22, 0.0032), padY = Math.max((d - b) * 0.22, 0.0027);
        const m = buildMap(code, jCodes, zi, undefined, true, { x0: a - padX, x1: c + padX, y0: b - padY, y1: d + padY, sh: 560 });
        if (!("missing" in m)) out.push({ ...m, focus: t.taz, name: t.name, fs: t.fsAccidents });
      }
      if (out.length >= 2) sm.sectors = { list: out, total: zz.rows.filter((x) => x.fsAccidents > 0).length };
    }
  }

  // ---------- risk groups (accid_muni) ----------
  let risk: unknown = { missing: ["hatzav"] };
  if (hasHatzav) {
    const ym = n(q1("SELECT MAX(YEARMONTH) m FROM hatzav")?.m) ?? 0;
    const months = (Math.floor(ym / 100) - 2021) * 12 + (ym % 100);
    const yearsSpan = months / 12;
    // Person-level Superfile (urban roads, 2021-2025): killed + severely injured per settlement. The casualty figures of the
    // risk-groups page and the age / e-bike rankings come from here, so every number on the page has the same scope
    // (the hatzav file also holds light injuries, interurban roads and months of 2026 and is used only for the vehicle shares).
    type SfAgg = { ksi: number; ages: { age: number; c: number }[]; ped: number; electric: number; moto: number };
    const sfRisk = tableExists("sf_persons") ? memo("sfRiskAgg", () => {
      const byLoc = new Map<number, SfAgg>();
      for (const r of q("SELECT loc, age_lo a, road_user ru, inv_type it, COUNT(*) c FROM sf_persons WHERE inj_sev IN ('הרוג','פצוע קשה') GROUP BY loc, age_lo, road_user, inv_type")) {
        const l = Number(r.loc), c = Number(r.c);
        const g = byLoc.get(l) ?? byLoc.set(l, { ksi: 0, ages: [], ped: 0, electric: 0, moto: 0 }).get(l)!;
        g.ksi += c;
        if (r.a !== null) g.ages.push({ age: Number(r.a), c });
        if (r.ru === "הולך רגל" || r.it === "הולך רגל") g.ped += c;
        if (r.ru === "אופניים חשמליים" || r.ru === "קורקינט חשמלי") g.electric += c;
        if (r.ru === "אופנוע וקטנוע") g.moto += c;
      }
      const yrs = q("SELECT DISTINCT year y FROM sf_persons WHERE year IS NOT NULL ORDER BY 1").map((r) => Number(r.y));
      const lastYear = yrs[yrs.length - 1] ?? 0;
      const lastMonth = Number(q1("SELECT MAX(month_n) m FROM sf_persons WHERE year=?", lastYear)?.m ?? 12);
      return { byLoc, years: yrs.length, updated: `${String(lastMonth).padStart(2, "0")}/${lastYear}` };
    }) : null;
    const locsOfAuth = (a: AuthorityRow) => (isRegional(a.status) && tableExists("localities") ? councilLocalities(a.code).map((l) => l.code) : [a.code]);
    const sfSum = (locs: number[] | null) => {
      const t = { ksi: 0, ped: 0, electric: 0, moto: 0, young: 0, mid: 0, old: 0 };
      if (!sfRisk) return t;
      for (const [l, g] of sfRisk.byLoc) {
        if (locs && !locs.includes(l)) continue;
        t.ksi += g.ksi; t.ped += g.ped; t.electric += g.electric; t.moto += g.moto;
        for (const x of g.ages) { if (x.age < 15) t.young += x.c; else if (x.age < 65) t.mid += x.c; else t.old += x.c; }
      }
      return t;
    };
    const sfYears = sfRisk?.years || yearsSpan;
    // Age-band shares for every authority, read once per data version.
    const ageTable = memo("ageTable", () => {
      const cols = AGE_RE.map((re) => col(re));
      const codeCol = C.code();
      const out = new Map<number, number[]>();
      if (!codeCol || cols.some((c) => !c)) return out;
      for (const r of q(`SELECT ${ident(codeCol)} code, ${cols.map((c, i) => `${ident(c!)} a${i}`).join(", ")} FROM ${PHYS} WHERE row_type='authority'`))
        out.set(Number(r.code), cols.map((_, i) => n(r[`a${i}`]) ?? 0));
      return out;
    });
    const ageShare = (lo: number, hi: number, authority: AuthorityRow) =>
      (ageTable.get(authority.code) ?? []).slice(lo, hi + 1).reduce((t, v) => t + v, 0) / 100;
    const { hzBy, natHz } = memo("hatzavAll", () => {
      const hz = q("SELECT * FROM hatzav");
      const by = new Map(hz.map((r) => [Number(r.MUNICODE), r]));
      const sumCol = (c: string) => hz.reduce((t: number, r) => t + (n(r[c]) ?? 0), 0);
      return { hzBy: by, natHz: { a: sumCol("INJ0_19"), b: sumCol("INJ20_64"), c: sumCol("INJ65_"), e: sumCol("ELECTRIC_INJ"), t: sumCol("INJTOTAL"),
        m: sumCol("MOTORCYCLE"), trk: sumCol("TRUCK"), v: sumCol("VEHICLE"), p: sumCol("PEDESTRINJ") } };
    });
    const per = (cnt: number, denom: number) => (denom > 0 ? (cnt / denom / yearsSpan) * 1e4 : null);
    type Metric = { key: string; f: (r: Record<string, unknown> | undefined, a: AuthorityRow) => number | null };
    const perSf = (cnt: number, denom: number) => (denom > 0 ? (cnt / denom / sfYears) * 1e4 : null);
    // killed + severely injured (Superfile, urban, 2021-2025) per 10,000 residents (of the age group) per year
    const metrics: Metric[] = sfRisk ? [
      { key: "age65", f: (_r, a) => perSf(sfSum(locsOfAuth(a)).old, a.pop * ageShare(8, 8, a)) },
      { key: "age0_14", f: (_r, a) => perSf(sfSum(locsOfAuth(a)).young, a.pop * ageShare(0, 2, a)) },
      { key: "age15_64", f: (_r, a) => perSf(sfSum(locsOfAuth(a)).mid, a.pop * ageShare(3, 7, a)) },
      { key: "ebikes", f: (_r, a) => perSf(sfSum(locsOfAuth(a)).electric, a.pop) },
    ] : [
      { key: "age65", f: (r, a) => (r ? per(n(r.INJ65_) ?? 0, a.pop * ageShare(8, 8, a)) : null) },
      { key: "age0_14", f: (r, a) => (r ? per(n(r.INJ0_19) ?? 0, a.pop * ageShare(0, 3, a)) : null) },
      { key: "age15_64", f: (r, a) => (r ? per(n(r.INJ20_64) ?? 0, a.pop * ageShare(4, 7, a)) : null) },
      { key: "ebikes", f: (r, a) => (r ? per(n(r.ELECTRIC_INJ) ?? 0, a.pop) : null) },
    ];
    metrics.push({ key: "motorcycles", f: sfRisk ? (_r, a) => perSf(sfSum(locsOfAuth(a)).moto, a.pop) : (r, a) => (r ? per(n(r.MOTORCYCLE) ?? 0, a.pop) : null) });
    // Ralbad's official abridged age groups (AGE_BANDS, 7 groups) from the person-level data (all injured people on urban roads):
    // injured per 10,000 residents of the age group per year. Age-group populations come from the CBS single-age file (pop_bands).
    const FINE_AGE = AGE_BANDS.map(([lo, hi], i) => ({ key: hi >= 200 ? `a${lo}p` : `a${lo}_${hi}`, lo, hi, band: i }));
    const bandPop = tableExists("pop_bands") ? memo("bandPopByCode", () => {
      const byLoc = new Map<number, number[]>();
      for (const r of q(`SELECT locality, ${AGE_BANDS.map((_, i) => `b${i}`).join(", ")} FROM pop_bands WHERE sa='סה"כ'`)) byLoc.set(Number(r.locality), AGE_BANDS.map((_, i) => Number(r[`b${i}`]) || 0));
      const out = new Map<number, number[]>();
      for (const a of auths) {
        const locs = isRegional(a.status) && tableExists("localities") ? councilLocalities(a.code).map((l) => l.code) : [a.code];
        const sum = AGE_BANDS.map(() => 0);
        for (const l of locs) (byLoc.get(l) ?? []).forEach((v, i) => { sum[i]! += v; });
        out.set(a.code, sum);
      }
      return out;
    }) : null;
    const fine = tableExists("sf_persons") && bandPop ? memo("sfFineAge", () => {
      const m = new Map<number, number[]>();
      const byLoc = new Map<number, { age: number; c: number }[]>();
      for (const x of q("SELECT loc, age_lo a, COUNT(*) c FROM sf_persons WHERE age_lo IS NOT NULL AND inj_sev IN ('הרוג','פצוע קשה','פצוע קל') GROUP BY loc, age_lo")) {
        const l = Number(x.loc);
        (byLoc.get(l) ?? byLoc.set(l, []).get(l)!).push({ age: Number(x.a), c: Number(x.c) });
      }
      // person-level ages are 5-year groups: 15-19 is split between 15-17 and 18-24 (see bandCounts)
      for (const [l, rows] of byLoc) m.set(l, bandCounts(rows));
      return { m, years: Number(q1("SELECT COUNT(DISTINCT year) c FROM sf_persons")?.c ?? 0) };
    }) : null;
    if (fine) FINE_AGE.forEach((g, k) => metrics.push({ key: g.key, f: (_r, a) => {
      const d = (bandPop!.get(a.code)?.[g.band] ?? 0) * fine.years;
      // a regional council is the sum of its settlements (the Superfile is keyed by settlement)
      const cnt = locsOfAuth(a).reduce((t, l) => t + (fine.m.get(l)?.[k] ?? 0), 0);
      return d > 0 ? (cnt / d) * 1e4 : null;
    } }));
    // Per-authority metric values (and peer-group key) for the whole country, computed once per data version.
    const metricVals = memo("riskMetricVals", () => {
      const out: Record<string, { code: number; v: number; peer: string; local: boolean }[]> = {};
      for (const m of metrics) {
        out[m.key] = [];
        for (const a of auths) {
          const r = hzBy.get(a.code);
          if (!a.pop) continue;
          const v = m.f(r, a);
          if (v !== null) out[m.key]!.push({ code: a.code, v, peer: isRegional(a.status) ? "regional" : peerKey(a).key, local: isLocalOrCity(a) || isRegional(a.status) });
        }
      }
      return out;
    });
    const rankings: Record<string, { value: number | null; rank: number | null; of: number | null; groupAvg: number | null; groupRank: number | null; groupOf: number | null; quartile: string | null }> = {};
    const peer = isRegional(au.status) ? { key: "regional", label: "מועצות אזוריות" } : peerKey(au);
    for (const m of metrics) {
      const all = new Map<number, number>(), grp = new Map<number, number>();
      for (const e of metricVals[m.key]!) {
        all.set(e.code, e.v);
        if (e.local && e.peer === peer.key) grp.set(e.code, e.v);
      }
      const nat = rankOf(all, code), g = rankOf(grp, code);
      const p = nat ? nat.rank / nat.of : 1;
      rankings[m.key] = {
        value: all.get(code) ?? null, rank: nat?.rank ?? null, of: nat?.of ?? null,
        groupAvg: grp.size ? [...grp.values()].reduce((t, v) => t + v, 0) / grp.size : null, groupRank: g?.rank ?? null, groupOf: g?.of ?? null,
        quartile: nat ? (p <= 0.25 ? "green" : p <= 0.5 ? "lightgreen" : p <= 0.75 ? "orange" : "red") : null,
      };
    }
    const h = hzBy.get(code);
    if (!h) { risk = { missing: ["hatzav: הרשות לא נמצאה בקובץ"] }; }
    else {
      const known = (n(h.INJ0_19) ?? 0) + (n(h.INJ20_64) ?? 0) + (n(h.INJ65_) ?? 0);
      const resShare = [ageShare(0, 2, au), ageShare(3, 7, au), ageShare(8, 8, au)];
      // The Ministry of Transport file uses its own three bands (0-19, 20-64, 65+); national resident shares come from the
      // CBS nine-band table, weighted by population (independent of the bulletin's 7 Ralbad age groups).
      const natAge = AGE_LABELS.map((_, i) => {
        let num = 0, den = 0;
        for (const x of auths) { const v = ageTable.get(x.code)?.[i]; if (v !== undefined && x.pop) { num += v * x.pop; den += x.pop; } }
        return den ? num / den : 0;
      });
      const sum = (a: number[], i: number, j: number) => a.slice(i, j + 1).reduce((t, v) => t + v, 0) / 100;
      // casualty figures: killed + severely injured, urban roads, 2021-2025 (Superfile); otherwise the hatzav totals
      const sa = sfRisk ? sfSum(locsOfAuth(au)) : null, sn = sfRisk ? sfSum(null) : null;
      const cas = sa
        ? { total: sa.ksi, over65: sa.old, under20: sa.young, ped: sa.ped, electric: sa.electric, known: sa.young + sa.mid + sa.old, a: sn!.young, b: sn!.mid, c: sn!.old, nTotal: sn!.ksi, nElectric: sn!.electric }
        : { total: n(h.INJTOTAL), over65: n(h.INJ65_), under20: n(h.INJ0_19), ped: n(h.PEDESTRINJ), electric: n(h.ELECTRIC_INJ), known, a: natHz.a, b: natHz.b, c: natHz.c, nTotal: natHz.t, nElectric: natHz.e };
      const cKnown = cas.known, cNat = cas.a + cas.b + cas.c;
      risk = {
        periodMonths: sfRisk ? sfRisk.years * 12 : months, yearsSpan: sfYears, updated: sfRisk ? sfRisk.updated : `${String(ym).slice(4)}/${String(ym).slice(0, 4)}`,
        casualtyBasis: sfRisk ? "ksi-urban-superfile" : "hatzav-all",
        totalInjured: cas.total, over65: cas.over65, under20: cas.under20, pedestrians: cas.ped,
        electric: cas.electric, motorcycles: sa ? sa.moto : n(h.MOTORCYCLE), trucks: n(h.TRUCK), vehicles: n(h.VEHICLE),
        vehicleShare: {
          motorcycle: n(h.VEHICLE) ? ((n(h.MOTORCYCLE) ?? 0) / Number(h.VEHICLE)) * 100 : null, nationalMotorcycle: natHz.v ? (natHz.m / natHz.v) * 100 : null,
          truck: n(h.VEHICLE) ? ((n(h.TRUCK) ?? 0) / Number(h.VEHICLE)) * 100 : null, nationalTruck: natHz.v ? (natHz.trk / natHz.v) * 100 : null,
        },
        shares: {
          injured: cKnown ? sfRisk ? [sa!.young / cKnown * 100, sa!.mid / cKnown * 100, sa!.old / cKnown * 100] : [(n(h.INJ0_19) ?? 0) / cKnown * 100, (n(h.INJ20_64) ?? 0) / cKnown * 100, (n(h.INJ65_) ?? 0) / cKnown * 100] : null,
          national: cNat ? [cas.a / cNat * 100, cas.b / cNat * 100, cas.c / cNat * 100] : null, knownAge: cKnown,
          residents: resShare.map((v) => v * 100), nationalResidents: [sum(natAge, 0, 2) * 100, sum(natAge, 3, 7) * 100, sum(natAge, 8, 8) * 100],
        },
        pedestrianShare: cas.total ? ((cas.ped ?? 0) / Number(cas.total)) * 100 : null,
        electricShare: cas.total ? ((cas.electric ?? 0) / Number(cas.total)) * 100 : null,
        nationalElectricShare: cas.nTotal ? (Number(cas.nElectric) / Number(cas.nTotal)) * 100 : null,
        rankings,
      };
    }
  }

  const partial = { accidents, pedestrians, road, risk, hotspots, casualties, regional };
  const links = memo("personsLink", () => ({ injured: linkPersons("injured"), involved: linkPersons("involved") })); // before the analysis: it joins on the link
  const micro = hasAcc && years.length ? microAnalysis(partial, code, L, years) : null;
  const persons = hasAcc && years.length ? personsSection(code, L, NAT, regional ? councilLocalities(code).map((l) => l.code) : [code], years, links) : null;
  const recs = hasAcc && years.length ? recommendations(partial, micro) : [];

  return {
    micro, recommendations: recs, persons, personsLinks: links,
    sf: sfSection(regional ? councilLocalities(code).map((l) => l.code) : [code]),
    meta: {
      code, name: au.name, status: au.status, district: au.district, generatedAt: new Date().toISOString(),
      arabicBulletin: masterMap().get(code)?.arabic ?? false,
      // asterisk for high commuting (#126): many of the severe casualties on the authority's roads live elsewhere
      highCommuting: (() => { const c = commutingStats(), m = c.byCode.get(code); return !!m && c.thresholdPct !== null && m.outsidePct >= c.thresholdPct; })(),
      outsideCasualtiesPct: commutingStats().byCode.get(code)?.outsidePct ?? null,
      highCommutingThresholdPct: commutingStats().thresholdPct,
      years, population: au.pop, populationPerYearLoaded: tableExists("population_by_year"),
      sources: q("SELECT source_id id, filename, uploaded_at, row_count rows, detail FROM data_sources"),
      missing, warnings,
    },
    profile, accidents, casualties, hotspots, road, pedestrians, risk, peers, ranking, comparisonNotes, map, smap, zones, sourceNote: SOURCE_NOTE,
    regional, matrix: regional && hasAcc ? settlementMatrix(code, years) : null,
    scopeLabel: regional ? "יישובי המועצה והדרכים הבין־עירוניות בשטחה" : "דרכים עירוניות",
  };
}
