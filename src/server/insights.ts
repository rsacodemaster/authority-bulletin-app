// Micro-analysis (ניתוח עומק) and recommendations (המלצות), derived from the authority's own findings.
//  - Focus topics: the two issues where the authority stands out most against the national comparison
//    (pedestrians, junctions, darkness, 60+ km/h roads, elderly, children, e-bikes, motorcycles).
//  - For each topic: trend, where it happens, leading locations, casualty ages (with the injured file), and accidents
//    within 150 m of schools / bus stops / elderly centres / leisure areas (with the POI layers).
//  - Recommendations: short rules that turn findings into actions, each pointing to a planning guide in the library.
import { q, q1, tableExists } from "./db.ts";
import { itmToWgs84 } from "./geo.ts";
import { POI_KINDS, type PoiKind } from "./importers/poi.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

interface Candidate { id: string; label: string; ratio: number; value: number | null; national: number | null; unit: string; where: string | null; events: number }

const FS = "severity_code IN (811,812)";
/** Ralbad's official abridged age groups ("תצורה מקוצרת", 7 groups) for the bulletins, Aluma and concise infographics.
 *  Every group is a whole number of the 5-year bins of the CBS single-age file and of the Superfile, so all sources line up.
 *  The 12-group detailed layout (15-17 / 18-24, 75-84 / 85+) cannot be built from 5-year age bins, so it is not used here. */
/** Ralbad's detailed age groups: 12 groups (the last, 85+, is open-ended). */
export const AGE_BANDS: [number, number, string][] = [[0, 4, "0–4"], [5, 9, "5–9"], [10, 14, "10–14"], [15, 17, "15–17"], [18, 24, "18–24"], [25, 34, "25–34"], [35, 44, "35–44"], [45, 54, "45–54"], [55, 64, "55–64"], [65, 74, "65–74"], [75, 84, "75–84"], [85, 200, "85+"]];
/** Short descriptive name of each group (same order as AGE_BANDS). */
export const AGE_NAMES = ["פעוטות וגיל רך", "ילדי גן וראשית יסודי", "ילדים בוגרים", "נוער ותיכון", "צעירים ונהגים חדשים", "בוגרים צעירים", "גילאי משפחה ויוממות", "בוגרים ותיקים בנהיגה", "טרום פרישה", "זקנים צעירים", "זקנים", "זקנים מבוגרים מאוד"];
/**
 * Counts per age group from person-level ages. The accident files give age in 5-year groups keyed by their lower bound
 * (0, 5, ..., 85), so the group 15-19 straddles the bands 15-17 and 18-24: it is split 3/5 and 2/5 (even spread over the years of age).
 */
export function bandCounts(rows: { age: unknown; c: number }[]): number[] {
  const out = AGE_BANDS.map(() => 0);
  for (const { age, c } of rows) {
    const lo = Number(age);
    if (!Number.isFinite(lo)) continue;
    const hi = lo >= 85 ? 89 : lo + 4;
    AGE_BANDS.forEach(([a, b], i) => {
      const ov = Math.min(b, hi) - Math.max(a, lo) + 1;
      if (ov > 0) out[i]! += (c * ov) / (hi - lo + 1);
    });
  }
  return out.map((v) => Math.round(v));
}

function candidates(r: R): Candidate[] {
  const c: Candidate[] = [];
  const add = (id: string, label: string, v: number | null | undefined, nat: number | null | undefined, unit: string, where: string | null, events: number) => {
    if (v === null || v === undefined || !nat) return;
    c.push({ id, label, ratio: v / nat, value: v, national: nat, unit, where, events });
  };
  const a = r.accidents, p = r.pedestrians, d = r.road, k = r.risk;
  if (p && !p.missing) add("ped", "פגיעה בהולכי רגל", p.sharePct, p.nationalSharePct, "% מהתאונות הקטלניות והקשות", "accident_type=1369", p.accidents);
  if (a && !a.missing) add("junction", "תאונות בצמתים", a.junction.sharePct, a.junction.nationalSharePct, "% מהתאונות הקטלניות והקשות", "is_junction=1", a.junction.fatal.at + a.junction.severe.at);
  if (d && !d.missing) {
    add("night", "תאונות בשעות החשכה", d.dark.pct, d.dark.nationalPct, "% מהתאונות הקטלניות והקשות", "day_night=5", d.dark.count);
    add("speed", "דרכים של 60 קמ״ש ומעלה", d.speed.over60Pct, d.speed.nationalOver60Pct, "% מהתאונות שהמהירות בהן ידועה", "speed_code>=2", Math.round((d.speed.known * (d.speed.over60Pct ?? 0)) / 100));
  }
  if (k && !k.missing) {
    const g = (id: string, label: string, x: R, cnt: number | null, where: string | null) => x && x.groupAvg ? add(id, label, x.value, x.groupAvg, "ל־10,000 בשנה, מול ממוצע הקבוצה", where, cnt ?? 0) : undefined;
    const inj = tableExists("injured");
    g("elderly", "נפגעים בני 65+", k.rankings.age65, k.over65, inj ? "EXISTS (SELECT 1 FROM injured i WHERE i.arow = a.rowid AND i.age>=65)" : null);
    g("children", "נפגעים בני 0–14", k.rankings.age0_14, k.under20, inj ? "EXISTS (SELECT 1 FROM injured i WHERE i.arow = a.rowid AND i.age<15)" : null);
    g("ebikes", "כלים זעירים חשמליים", k.rankings.ebikes, k.electric, null);
    g("motorcycles", "אופנועים וקטנועים", k.rankings.motorcycles, k.motorcycles, null);
  }
  return c.sort((x, y) => y.ratio - x.ratio);
}

/** Two focus topics with a deep dive each. `L` is the authority's accident filter (with one `?` for the code). */
export function microAnalysis(r: R, code: number, L: string, years: number[]) {
  const all = candidates(r);
  // prefer topics the accident file can locate; need enough events to say something
  const pick = all.filter((c) => c.ratio > 1.05 && c.events >= 5 && c.where).slice(0, 2);
  if (pick.length < 2) for (const c of all) if (pick.length < 2 && c.where && c.events >= 3 && !pick.includes(c)) pick.push(c);
  const topics = pick.map((t) => deepDive(t, r, code, L, years));
  return { candidates: all.map(({ where: _w, ...x }) => x), topics, flags: all.filter((c) => !c.where && c.ratio > 1.15).map(({ where: _w, ...x }) => x) };
}

function deepDive(t: Candidate, r: R, code: number, L: string, years: number[]) {
  const W = `${L.replace(/\browid\b/g, "a.rowid")} AND ${FS} AND ${t.where}`;
  const base = `FROM accidents a WHERE ${W}`;
  const byYear = years.map((y) => {
    const x = q1(`SELECT COUNT(*) c, SUM(killed) k, SUM(severe) s ${base} AND year=?`, code, y)!;
    return { year: y, accidents: Number(x.c ?? 0), killed: Number(x.k ?? 0), severe: Number(x.s ?? 0) };
  });
  const tot = byYear.reduce((s, x) => s + x.accidents, 0);
  const share = (cond: string) => { const v = Number(q1(`SELECT COUNT(*) c ${base} AND ${cond}`, code)?.c ?? 0); return { n: v, pct: tot ? (v / tot) * 100 : null }; };
  const breakdown = [
    { label: "בצומת", ...share("is_junction=1") }, { label: "לא בצומת", ...share("is_junction=0") },
    { label: "בלילה", ...share("day_night=5") }, { label: "בסוף שבוע (שישי–שבת)", ...share("weekday IN (6,7)") },
    ...(t.id === "ped" ? [{ label: "במעבר חצייה", ...share("cross_point IN (3,4)") }, { label: "הולך הרגל התפרץ / מוסתר", ...share("cross_type IN (1,2)") }] : []),
  ].filter((b) => b.n > 0 && !(t.id === "junction" && /צומת/.test(b.label)) && !(t.id === "night" && b.label === "בלילה"));
  const urban = !r.regional;
  const places = urban
    ? q(`SELECT street1 s, street2 s2, is_junction j, COUNT(*) c FROM accidents a WHERE ${W} AND street1>0 GROUP BY CASE WHEN is_junction=1 THEN urban_junction ELSE street1 END ORDER BY 4 DESC LIMIT 5`, code)
    : q(`SELECT road1 s, road2 s2, is_junction j, COUNT(*) c FROM accidents a WHERE ${W} AND (road1>0 OR street1>0) GROUP BY road1, locality ORDER BY 4 DESC LIMIT 5`, code);
  const name = (loc: number, s: number) => (tableExists("streets") ? q1<{ name: string }>("SELECT name FROM streets WHERE locality=? AND street_code=? LIMIT 1", loc, s)?.name : null) ?? `קוד ${s}`;
  const topPlaces = places.map((p) => ({
    name: urban ? (Number(p.j) === 1 && Number(p.s2) > 0 ? `${name(code, Number(p.s))} / ${name(code, Number(p.s2))}` : name(code, Number(p.s))) : Number(p.s) > 0 ? `כביש ${p.s}` : "דרך ביישוב",
    junction: Number(p.j) === 1, accidents: Number(p.c),
  }));
  // casualty ages (injured file)
  let ages: { label: string; n: number }[] | null = null;
  if (tableExists("injured")) {
    const rows = q(`SELECT i.age age, COUNT(*) c FROM injured i JOIN accidents a ON i.arow = a.rowid WHERE ${W} AND i.sev IN (1,2) AND i.age IS NOT NULL GROUP BY 1`, code);
    { const bc = bandCounts(rows.map((x) => ({ age: x.age, c: Number(x.c) }))); ages = AGE_BANDS.map(([, , label], i) => ({ label, n: bc[i]! })); }
  }
  // proximity to points of interest (150 m)
  const near = poiProximity(`${W}`, code, tot);
  return { id: t.id, label: t.label, value: t.value, national: t.national, ratio: t.ratio, unit: t.unit, total: tot, byYear, breakdown, topPlaces, ages, near };
}

function poiProximity(W: string, code: number, total: number) {
  if (!tableExists("poi") || !total) return null;
  const kinds = q<{ kind: string }>("SELECT DISTINCT kind FROM poi").map((k) => k.kind as PoiKind);
  const acc = q(`SELECT x, y FROM accidents a WHERE ${W} AND x>0`, code).map((a) => itmToWgs84(Number(a.x), Number(a.y)));
  if (!acc.length) return null;
  const lons = acc.map((p) => p[0]), lats = acc.map((p) => p[1]);
  const box = [Math.min(...lons) - 0.01, Math.min(...lats) - 0.01, Math.max(...lons) + 0.01, Math.max(...lats) + 0.01];
  const kx = 111320 * Math.cos((31.5 * Math.PI) / 180), ky = 110574;
  return kinds.map((kind) => {
    const pts = q<{ lon: number; lat: number }>("SELECT lon, lat FROM poi WHERE kind=? AND lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?", kind, box[0]!, box[2]!, box[1]!, box[3]!);
    const n = acc.filter(([lon, lat]) => pts.some((p) => Math.hypot((p.lon - lon) * kx, (p.lat - lat) * ky) <= 150)).length;
    return { kind, label: POI_KINDS[kind] ?? kind, points: pts.length, accidents: n, pct: (n / acc.length) * 100 };
  });
}

// ---------- recommendations ----------
interface Rec { priority: number; topic: string; finding: string; actions: string[]; refs: string[] }
const fmt = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("he-IL", { maximumFractionDigits: d, minimumFractionDigits: d }));

export function recommendations(r: R, micro: R): Rec[] {
  const out: Rec[] = [];
  const a = r.accidents, p = r.pedestrians, d = r.road, h = r.hotspots, k = r.risk, c = r.casualties;
  const over = (v: number | null | undefined, n: number | null | undefined, f = 1.1) => v !== null && v !== undefined && !!n && v > n * f;
  if (p && !p.missing && over(p.sharePct, p.nationalSharePct)) out.push({
    priority: (p.sharePct / p.nationalSharePct) * 2, topic: "הולכי רגל",
    finding: `${fmt(p.sharePct)}% מהתאונות הקטלניות והקשות הן פגיעה בהולך רגל (${fmt(p.nationalSharePct)}% ארצי).`,
    actions: ["מעברי חצייה מוגבהים ואיי תנועה במעברים ארוכים, בעדיפות במוקדים מעמוד המוקדים", "הארכת זמני חצייה ומופע מקדים להולכי רגל ברמזורים",
      p.crossingLighting?.notWorking + p.crossingLighting?.noLighting > 0 ? "סקר תאורה במעברי חצייה – נמצאו פגיעות בלילה במעברים ללא תאורה תקינה" : "בדיקת תאורה ונראות במעברי חצייה"],
    refs: ["תכנון הולכי רגל בערים (משרד התחבורה)", "Proven Safety Countermeasures (FHWA)", "נסיעה במרחב עירוני – מיתון תנועה"],
  });
  if (a && !a.missing && over(a.junction.sharePct, a.junction.nationalSharePct)) {
    const jt = a.junctionTypes?.authority?.pct;
    out.push({
      priority: a.junction.sharePct / a.junction.nationalSharePct * 1.8, topic: "צמתים",
      finding: `${fmt(a.junction.sharePct)}% מהתאונות הקטלניות והקשות בצמתים (${fmt(a.junction.nationalSharePct)}% ארצי)${jt ? `; ${fmt(jt.signal)}% בצמתים מרומזרים` : ""}.`,
      actions: ["סקר בטיחות (Road Safety Audit) ב־3 הצמתים המובילים", jt && jt.signal >= 50 ? "בחינת מופעי רמזור: פנייה שמאלה מוגנת והפרדת מופעים להולכי רגל" : "בחינת המרת צמתים לא מרומזרים מסוכנים למעגלי תנועה",
        "שיפור נראות בצומת: קיצור מרחקי חצייה, סימון והרחקת חנייה מהפינות"],
      refs: ["הנחיות לתכנון רמזורים", "Proven Safety Countermeasures (FHWA)", "Global Street Design Guide (NACTO)"],
    });
  }
  if (d && !d.missing && over(d.speed.over60Pct, d.speed.nationalOver60Pct)) out.push({
    priority: d.speed.over60Pct / d.speed.nationalOver60Pct * 1.6, topic: "מהירות",
    finding: `${fmt(d.speed.over60Pct)}% מהתאונות הקטלניות והקשות בדרכים של 60 קמ״ש ומעלה (${fmt(d.speed.nationalOver60Pct)}% ארצי).`,
    actions: ["בחינת הורדת המהירות המותרת ל־50 ול־30 קמ״ש ברחובות עם פעילות הולכי רגל", "אמצעי מיתון (צמצום רוחב נתיב, הגבהות) בקטעים המובילים", "אכיפה אלקטרונית במוקדים"],
    refs: ["ניהול מהירות נהיגה (משרד התחבורה)", "Speed Management (WHO / GRSP)", "הנחיות מהירות"],
  });
  if (d && !d.missing && over(d.dark.pct, d.dark.nationalPct)) out.push({
    priority: d.dark.pct / d.dark.nationalPct * 1.3, topic: "תאורה ושעות החשכה",
    finding: `${fmt(d.dark.pct)}% מהתאונות הקטלניות והקשות בחשכה (${fmt(d.dark.nationalPct)}% ארצי).`,
    actions: ["סקר תאורה לילי לאורך הרחובות והצמתים המובילים", "תאורה ממוקדת במעברי חצייה", "בחינת אכיפה בשעות הלילה"],
    refs: ["מפרט כללי להצבה ואחזקה של רמזורים / תאורה", "Cities Safer by Design (WRI)"],
  });
  if (h && !h.missing && !h.regional && h.streets?.top?.length) {
    const s = h.streets.top.slice(0, 3);
    out.push({
      priority: 1.5, topic: "רחובות מובילים",
      finding: `${s.map((x: R) => `${x.name} (${x.count}${x.per1000m ? `, ${fmt(x.per1000m, 1)} ל־1,000 מ׳` : ""})`).join(", ")}.`,
      actions: ["תוכנית טיפול רחובית: חתך רחוב, נתיבים, חניה ומעברי חצייה", s.some((x: R) => (x.lanes ?? 0) >= 3) ? "בחינת צמצום נתיבים (Road Diet) ברחובות של 3 נתיבים ומעלה" : "בחינת מיתון תנועה לאורך הרחוב"],
      refs: ["הנחיות לתכנון רחובות בערים – מרחב הרחוב", "Design Manual for Urban Roads and Streets"],
    });
  }
  if (h?.regional && h.roads?.roads?.length) out.push({
    priority: 1.6, topic: "דרכים בין־עירוניות",
    finding: `${h.roads.roads.slice(0, 3).map((x: R) => `כביש ${x.road} (${x.fsAccidents})`).join(", ")}.`,
    actions: ["העברת הממצאים לנתיבי ישראל לבחינת סקר בטיחות בקטעים", "בחינת צמתי הכניסה ליישובים (מעגלי תנועה / האטה)"],
    refs: ["ניהול מהירות נהיגה", "Proven Safety Countermeasures (FHWA)"],
  });
  if (k && !k.missing) {
    const q4 = (x: R) => x?.quartile === "red" || x?.quartile === "orange";
    const pos = (x: R) => `מקום ${x.rank} מתוך ${x.of} בארץ${x.groupOf > 1 ? `; ממוצע הקבוצה ${fmt(x.groupAvg, 1)}` : ""}`;
    if (q4(k.rankings.age65)) out.push({ priority: 1.4, topic: "בני 65+", finding: `${fmt(k.rankings.age65.value, 1)} נפגעים בני 65+ ל־10,000 בני 65+ בשנה (${pos(k.rankings.age65)}).`,
      actions: ["הארכת זמני חצייה סביב מרכזי יום, מרפאות ומרכזי קניות", "ספסלים ואיי מנוחה במעברים רחבים", "הסברה בשיתוף מרכזי הגיל השלישי"], refs: ["תכנון הולכי רגל בערים", "Child-friendly / Age-friendly street design"] });
    if (q4(k.rankings.age0_14)) out.push({ priority: 1.4, topic: "ילדים", finding: `${fmt(k.rankings.age0_14.value, 1)} נפגעים בני 0–14 ל־10,000 בני 0–14 בשנה (${pos(k.rankings.age0_14)}).`,
      actions: ["אזורי 30 קמ״ש והסדרי תנועה סביב מוסדות חינוך", "מסלולי הליכה בטוחים לבית הספר"], refs: ["הנחיות לתכנון הסדרי תנועה בקרבת מוסדות חינוך", "תכנון מרחב הרחוב לילדים צעירים (Urban95)"] });
    if (q4(k.rankings.ebikes)) out.push({ priority: 1.3, topic: "כלים זעירים חשמליים", finding: `${fmt(k.rankings.ebikes.value, 1)} נפגעים רוכבי כלים זעירים חשמליים ל־10,000 תושבים בשנה (${pos(k.rankings.ebikes)}).`,
      actions: ["רשת שבילי אופניים רציפה ומופרדת בצירים הראשיים", "אכיפה והסברה לבני נוער"], refs: ["הנחיות לתכנון רחובות – תנועת אופניים", "LTN 1/20 Cycle Infrastructure Design"] });
    if (q4(k.rankings.motorcycles)) out.push({ priority: 1.2, topic: "אופנועים וקטנועים", finding: `${fmt(k.rankings.motorcycles.value, 1)} נפגעים רוכבי אופנוע וקטנוע (הרוגים ופצועים קשה) ל־10,000 תושבים בשנה (${pos(k.rankings.motorcycles)}).`,
      actions: ["בחינת הצמתים המובילים לתאונות אופנועים וקטנועים (פנייה שמאלה, נראות)", "אכיפת מהירות בצירים ראשיים"], refs: ["Proven Safety Countermeasures (FHWA)"] });
    if (k.vehicleShare?.truck && k.vehicleShare?.nationalTruck && k.vehicleShare.truck > k.vehicleShare.nationalTruck * 1.3) out.push({ priority: 1.1, topic: "משאיות",
      finding: `${fmt(k.vehicleShare.truck, 1)}% מכלי הרכב המעורבים הם משאיות מעל 3.5 טון (${fmt(k.vehicleShare.nationalTruck, 1)}% ארצי).`,
      actions: ["בחינת מסלולי משאיות ושעות תנועה מוגבלות במרכזי היישוב", "דרישת שדה ראייה ישיר / מצלמות למשאיות בעבודות הרשות"], refs: ["Direct Vision Standard (TfL)"] });
  }
  if (c && !c.missing && c.vsNationalPct !== null && c.vsNationalPct > 15) out.push({ priority: 1 + c.vsNationalPct / 100, topic: "מבט כולל",
    finding: `שיעור ההרוגים והפצועים קשה גבוה בכ־${fmt(c.vsNationalPct)}% מהשיעור הארצי.`,
    actions: ["הקמת ועדת בטיחות עירונית עם יעד שנתי מדיד", "מעקב רבעוני אחרי המוקדים מול הרלב״ד"], refs: ["Global Plan for the Decade of Action (WHO)"] });
  for (const t of micro?.topics ?? []) {
    const near = (t.near ?? []).filter((x: R) => x.pct >= 20);
    if (near.length) out.push({ priority: 1.2, topic: `${t.label} – ליד מוקדי פעילות`, finding: near.map((x: R) => `${fmt(x.pct)}% מהתאונות בנושא אירעו עד 150 מ׳ מ${x.label}`).join("; ") + ".",
      actions: near.map((x: R) => x.kind === "poi_schools" ? "הסדרי בטיחות סביב מוסדות החינוך שבקרבת המוקדים" : x.kind === "poi_bus" ? "בחינת מיקום תחנות ומעברי חצייה סמוכים" : "הסדרי בטיחות סביב המוקדים"),
      refs: ["הנחיות לתכנון הסדרי תנועה בקרבת מוסדות חינוך"] });
  }
  return out.sort((x, y) => y.priority - x.priority).slice(0, 6);
}
