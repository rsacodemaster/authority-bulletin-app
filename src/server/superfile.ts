// Person-level analysis from the Superfile (sf_persons): who is hurt, where, by whom, and when.
// Everything is computed from one in-memory pass over the rows of the scope, so the authority and the national
// baseline use exactly the same code. "KSI" = killed or severely injured persons.
import { q, tableExists } from "./db.ts";
import { AGE_BANDS, bandCounts } from "./insights.ts";

const KSI_LABELS = new Set(["הרוג", "פצוע קשה"]);

/** Road-user groups, in display order. */
export const USER_GROUPS = [
  { key: "ped", label: "הולכי רגל", users: ["הולך רגל"] },
  { key: "car", label: "רכב פרטי ומונית", users: ["רכב פרטי", "מונית"] },
  { key: "moto", label: "אופנוע וקטנוע", users: ["אופנוע וקטנוע"] },
  { key: "micro", label: "אופניים וקורקינט חשמליים", users: ["אופניים חשמליים", "קורקינט חשמלי"] },
  { key: "bike", label: "אופניים", users: ["אופניים"] },
  { key: "heavy", label: "משאית ורכב מסחרי", users: ["רכב מסחרי ומשאית", "טרקטור", "ממונע לא מרושין אחר", "רכב עבודה", "גרור / נתמך"] },
  { key: "bus", label: "אוטובוס", users: ["אוטובוס", "אוטובוס זעיר"] },
  { key: "other", label: "אחר / לא ידוע", users: ["אחר", "לא ידוע", "אמבולנס", "רכבת"] as string[] },
] as const;
type GroupKey = (typeof USER_GROUPS)[number]["key"];
const groupOf = (u: string | null): GroupKey => USER_GROUPS.find((g) => (g.users as readonly string[]).includes(u ?? ""))?.key ?? "other";

export const AGE_BINS: [number, number, string][] = AGE_BANDS; // Ralbad's official 7 age groups
const PED_AGE_BINS: [number, number, string][] = AGE_BANDS;
const bin = (bins: [number, number, string][], a: number | null) => (a === null ? -1 : bins.findIndex(([lo, hi]) => a >= lo && a <= hi));

export const VICTIMS = [{ key: "ped", label: "הולכי רגל" }, { key: "two", label: "אופניים וקורקינט חשמליים" }, { key: "moto", label: "אופנוע וקטנוע" }, { key: "car", label: "רכב פרטי ומונית" }, { key: "other", label: "אחר" }] as const;
export const HITTERS = [{ key: "heavy", label: "משאית / מסחרי" }, { key: "bus", label: "אוטובוס" }, { key: "car", label: "רכב פרטי / מונית" }, { key: "moto", label: "אופנוע וקטנוע" }, { key: "two", label: "אופניים / חשמליים" }, { key: "none", label: "ללא צד שני" }] as const;
const victimClass = (g: GroupKey): (typeof VICTIMS)[number]["key"] => (g === "ped" ? "ped" : g === "micro" || g === "bike" ? "two" : g === "moto" ? "moto" : g === "car" ? "car" : "other");
const hitterClass = (g: GroupKey): (typeof HITTERS)[number]["key"] => (g === "heavy" ? "heavy" : g === "bus" ? "bus" : g === "moto" ? "moto" : g === "micro" || g === "bike" ? "two" : "car");
const HITTER_PRIORITY = ["heavy", "bus", "car", "moto", "two"];

const PED_PLACE = [
  ["במעבר חצייה עם רמזור", /במעבר חצייה עם רמזור/], ["במעבר חצייה בלי רמזור", /במעבר חצייה בלי רמזור/],
  ["לא במעבר – ליד צומת", /לא במעבר - ליד צומת/], ["לא במעבר – לא ליד צומת", /לא במעבר - לא ליד צומת/],
] as const;
const PED_WAY = [["חצה רגיל", /^חצה רגיל$/], ["התפרץ אל הכביש", /התפרץ/], ["חצה כשהוא מוסתר", /מוסתר/], ["לא חצה (על הכביש)", /^לא חצה$/], ["אחר", /^אחר$/]] as const;
const CONTROL = [
  ["רמזור תקין", /^(ישן-)?רמזור תקין$/], ["רמזור מהבהב", /רמזור מהבהב/], ["תמרור עצור", /תמרור עצור/], ["זכות קדימה", /זכות קדימה/],
  ["מעגל תנועה", /^מעגל תנועה$/], ["ללא בקרה", /^(ללא רמזור\/תמרור|ישן-אין בקרה)$/], ["אחר", /^(ישן-)?אחר$/],
] as const;
const INFRA_SKIP = new Set(["לא ידוע טכני", "אחר", "לא ידוע"]);
const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

interface P {
  year: number; ru: string | null; it: string | null; sev: string | null; age: number | null; g: string | null; s: string | null;
  res: number | null; loc: number; h: number | null; wd: string | null; pp: string | null; pw: string | null;
  young: string | null; nd: string | null; aj: string | null; c: string | null; i: string | null; acc: number; dn: string | null;
}

const bucketCount = <T extends readonly (readonly [string, RegExp])[]>(defs: T, values: (string | null)[]) => {
  const counts = defs.map(() => 0);
  for (const v of values) { if (!v) continue; const k = defs.findIndex(([, re]) => re.test(v)); if (k >= 0) counts[k]!++; }
  return { labels: defs.map(([l]) => l), counts, known: counts.reduce((a, b) => a + b, 0) };
};

/** Aggregate counts for the persons of one scope. `locs` (authority localities) enables the residents split. */
function aggregate(rows: P[], years: number[], locs: number[] | null) {
  const ksi = rows.filter((r) => r.sev && KSI_LABELS.has(r.sev));
  const out: Record<string, unknown> = { persons: rows.length, accidents: new Set(rows.map((r) => r.acc)).size, ksi: ksi.length, killed: ksi.filter((r) => r.sev === "הרוג").length };

  // road users
  out.users = USER_GROUPS.map((g) => {
    const mine = ksi.filter((r) => groupOf(r.ru) === g.key);
    return { key: g.key, label: g.label, total: mine.length, killed: mine.filter((r) => r.sev === "הרוג").length, byYear: years.map((y) => mine.filter((r) => r.year === y).length) };
  });

  // age and gender (known only)
  const ageKnown = ksi.filter((r) => r.age !== null);
  out.ages = { labels: AGE_BINS.map((b) => b[2]), counts: bandCounts(ageKnown.map((r) => ({ age: r.age, c: 1 }))), known: ageKnown.length };
  // all injured people (killed, severe and light) by age band: the risk-groups page shows it in ten-year groups
  const injuredAge = rows.filter((r) => r.age !== null && r.sev && (KSI_LABELS.has(r.sev) || r.sev === "פצוע קל"));
  out.agesAll = { labels: AGE_BINS.map((b) => b[2]), counts: bandCounts(injuredAge.map((r) => ({ age: r.age, c: 1 }))), known: injuredAge.length };
  const gk = ksi.filter((r) => r.g === "זכר" || r.g === "נקבה");
  out.gender = { male: gk.filter((r) => r.g === "זכר").length, female: gk.filter((r) => r.g === "נקבה").length };
  const sk = ksi.filter((r) => r.s === "יהודים" || r.s === "ערבים" || r.s === "אחרים" || r.s === "זרים");
  // Foreigners ("זרים") are a separate group: they are NOT folded into "others" (#61). The sector chart covers Jews, Arabs and
  // others (= "אחרים") only; `foreigners` and `unknown` (sector missing or "לא ידוע טכני") are reported so the page can say what is excluded.
  out.sector = { jews: sk.filter((r) => r.s === "יהודים").length, arabs: sk.filter((r) => r.s === "ערבים").length, others: sk.filter((r) => r.s === "אחרים").length,
    foreigners: sk.filter((r) => r.s === "זרים").length, unknown: ksi.length - sk.length, total: ksi.length };

  // residents
  if (locs) {
    const set = new Set(locs);
    const res = ksi.filter((r) => r.res !== null && r.res > 0);
    out.residents = { resident: res.filter((r) => set.has(r.res!)).length, outside: res.filter((r) => !set.has(r.res!)).length, unknown: ksi.length - res.length };
  }

  // pedestrians
  const ped = ksi.filter((r) => r.it === "הולך רגל" || r.ru === "הולך רגל");
  const pAge = ped.filter((r) => r.age !== null);
  out.ped = {
    total: ped.length, killed: ped.filter((r) => r.sev === "הרוג").length, byYear: years.map((y) => ped.filter((r) => r.year === y).length),
    ages: { labels: PED_AGE_BINS.map((b) => b[2]), counts: bandCounts(pAge.map((r) => ({ age: r.age, c: 1 }))), known: pAge.length },
    place: bucketCount(PED_PLACE, ped.map((r) => r.pp)), way: bucketCount(PED_WAY, ped.map((r) => r.pw)),
    female: ped.filter((r) => r.g === "נקבה").length, genderKnown: ped.filter((r) => r.g === "זכר" || r.g === "נקבה").length,
  };

  // victim × other-party matrix over accidents with at least one KSI person
  const byAcc = new Map<number, P[]>();
  for (const r of rows) { const a = byAcc.get(r.acc); if (a) a.push(r); else byAcc.set(r.acc, [r]); }
  const ksiAcc = [...byAcc.values()].filter((ps) => ps.some((r) => r.sev && KSI_LABELS.has(r.sev)));
  const matrix = VICTIMS.map(() => HITTERS.map(() => 0));
  for (const ps of ksiAcc) {
    // "בעל רכב" (the vehicle's owner, e.g. a driver who left the scene) is a vehicle in the accident too: without it a pedestrian hit by such a car was "no other party" (#166)
    const drivers = ps.filter((r) => r.it === "נהג" || r.it === "רוכב" || r.it === "בעל רכב").map((r) => groupOf(r.ru));
    for (const v of ps) {
      if (!v.sev || !KSI_LABELS.has(v.sev)) continue;
      const vg = groupOf(v.ru);
      const others = [...drivers];
      if (v.it !== "הולך רגל") { const k = others.indexOf(vg); if (k >= 0) others.splice(k, 1); } // own vehicle's driver is not the "other party"
      // an unclassified vehicle ("other / unknown") ranks below a known one: a motorcycle next to it is the other party, not a car (#166)
      const classes = others.map((g) => (g === "other" ? "unk" : hitterClass(g)));
      const h = HITTER_PRIORITY.find((c) => classes.includes(c as never)) ?? (classes.includes("unk" as never) ? "car" : "none");
      matrix[VICTIMS.findIndex((x) => x.key === victimClass(vg))]![HITTERS.findIndex((x) => x.key === h)]!++;
    }
  }
  out.matrix = matrix;

  // drivers (accident level)
  const flagAcc = (f: (r: P) => boolean) => ksiAcc.filter((ps) => ps.some(f)).length;
  const youngAcc = ksiAcc.filter((ps) => ps.some((r) => r.it === "נהג" && r.young === "כן"));
  const drv = ksiAcc.flatMap((ps) => ps.filter((r) => r.it === "נהג"));
  out.drivers = {
    accidents: ksiAcc.length, young: youngAcc.length, newDrivers: flagAcc((r) => r.it === "נהג" && r.nd === "כן"),
    youngByYear: years.map((y) => youngAcc.filter((ps) => ps[0]!.year === y).length), accByYear: years.map((y) => ksiAcc.filter((ps) => ps[0]!.year === y).length),
    // young = driver up to age 24 (person-level file, 5-year age groups). Two different counts, to be labelled separately (#123, #108, #109):
    //   young          = accidents (killed / severe) with at least one young driver   -> youngPct = share of all accidents
    //   youngDrivers   = young drivers involved in those accidents (an accident can have two)
    youngPct: ksiAcc.length ? (youngAcc.length / ksiAcc.length) * 100 : null,
    youngDrivers: drv.filter((r) => r.young === "כן").length,
  };

  // time of day / week (accident level)
  const hours = Array(24).fill(0) as number[], wd = WEEKDAYS.map(() => 0);
  for (const ps of ksiAcc) { const a = ps[0]!; if (a.h !== null && a.h >= 0 && a.h < 24) hours[a.h]!++; const k = WEEKDAYS.indexOf(a.wd ?? ""); if (k >= 0) wd[k]!++; }
  out.time = { hours, weekdays: wd, weekdayLabels: WEEKDAYS, night: ksiAcc.filter((ps) => ps[0]!.dn === "לילה").length };

  // junction control / infrastructure (accident level)
  const junc = ksiAcc.filter((ps) => ps[0]!.aj === "בצומת");
  out.junction = { accidents: ksiAcc.length, atJunction: junc.length, control: bucketCount(CONTROL, junc.map((ps) => ps[0]!.c)) };
  const infra = new Map<string, number>();
  for (const ps of ksiAcc) { const i = ps[0]!.i; if (i && !INFRA_SKIP.has(i)) infra.set(i, (infra.get(i) ?? 0) + 1); }
  out.infra = [...infra].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, n]) => ({ label, n }));
  return out;
}

const COLS = `year, road_user ru, inv_type it, inj_sev sev, age_lo age, gender g, sector s, res, loc, hour_lo h, weekday wd,
  ped_place pp, ped_way pw, young, newdrv nd, at_junction aj, control c, infra i, acc, day_night dn`;

let natCache: { version: string; value: Record<string, unknown> } | null = null;

export function sfAvailable(): boolean { return tableExists("sf_persons"); }

/** `locs`: settlement codes of the authority (one for a city / local council, several for a regional council). */
export function sfSection(locs: number[]) {
  if (!sfAvailable() || !locs.length) return null;
  const years = q<{ y: number }>("SELECT DISTINCT year y FROM sf_persons WHERE year IS NOT NULL ORDER BY 1").map((r) => Number(r.y));
  const ver = String(q<{ v: string }>("SELECT uploaded_at v FROM data_sources WHERE source_id='superfile'")[0]?.v ?? "");
  if (!natCache || natCache.version !== ver) {
    natCache = { version: ver, value: aggregate(q<P & Record<string, unknown>>(`SELECT ${COLS} FROM sf_persons`) as unknown as P[], years, null) };
  }
  const mine = q<P & Record<string, unknown>>(`SELECT ${COLS} FROM sf_persons WHERE loc IN (${locs.map(Number).join(",")})`) as unknown as P[];
  const a = aggregate(mine, years, locs);
  // residents of the authority who were hurt elsewhere
  const away = q<{ n: number; nm: string }>(`SELECT COUNT(*) n, loc_name nm FROM sf_persons WHERE res IN (${locs.map(Number).join(",")}) AND loc NOT IN (${locs.map(Number).join(",")}) AND inj_sev IN ('הרוג','פצוע קשה') GROUP BY loc_name ORDER BY 1 DESC`);
  a.residentsAway = { total: away.reduce((t, r) => t + Number(r.n), 0), top: away.slice(0, 3).map((r) => ({ name: String(r.nm), n: Number(r.n) })) };
  return {
    authority: a, national: natCache.value, years,
    userGroups: USER_GROUPS.map((g) => ({ key: g.key, label: g.label })), victims: VICTIMS, hitters: HITTERS, ageLabels: AGE_BINS.map((b) => b[2]),
    source: sfSource(),
  };
}

function sfSource() {
  const r = q<{ filename: string; row_count: number; detail: string }>("SELECT filename, row_count, detail FROM data_sources WHERE source_id='superfile'")[0];
  return r ? { filename: String(r.filename), rows: Number(r.row_count), detail: String(r.detail) } : null;
}
