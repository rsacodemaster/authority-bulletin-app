// Renders the bulletin (structure based on the Holon 2026 report, revised after the 11/2026 feedback round)
// from /api/report/:code.
import { OWN } from "./i18n.ts";
import { isLtr, COLORS, PALETTE, columnChart, esc, fmt, gauge, groupedColumns, hbars, legendAuth, lineChart, marksChart, pairBars, pct, quartileLight, rtlText, stackedYears, trendColumns } from "./charts.ts";
import { donut, genderInfographic, hero, insights, keyvals, splitCols, stackRows, type IconName } from "./widgets.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

const SOURCE_LABEL: Record<string, string> = {
  authorities: "נתוני הרשויות המקומיות (הלמ״ס)", accidents: "מאגר התאונות והנפגעים של הרלב״ד", hatzav: "נפגעים לפי רשות מוניציפלית (משרד התחבורה)",
  streets: "רשימת הרחובות (הלמ״ס)", population: "אוכלוסייה לפי יישוב ושנה (הלמ״ס)", gis: "רשת הרחובות והכבישים (חברת מפה)",
  taz_zones: "אזורי תנועה – גבולות (נתיבי ישראל, מודל ארצי)", taz_data: "אזורי תנועה – אוכלוסייה ותעסוקה (נתיבי ישראל, מודל ארצי)", roundabouts: "מעגלי תנועה (משרד התחבורה)", signals: "צמתים מרומזרים (משרד התחבורה)",
  injured: "נתוני הרלב״ד – נפגעים", involved: "נתוני הרלב״ד – מעורבים", superfile: "נתוני הרלב״ד – מעורבים בתאונות", localities: "רשימת היישובים (הלמ״ס)", ages: "אוכלוסייה לפי גיל בודד (הלמ״ס)",
  authority_master: "נתוני היסוד של הרשויות (הרלב״ד)", authority_notes: "הערות מתודולוגיות לפי רשות (הרלב״ד)", authority_names: "שמות הרשויות בשפות נוספות (הרלב״ד)", street_lengths: "אורכי רחובות לפי רשות (הרלב״ד, על בסיס שכבת מפה)",
  poi_schools: "מוסדות חינוך", poi_bus: "תחנות אוטובוס", poi_elderly: "מרכזים לגיל השלישי", poi_leisure: "מרכזי בילוי ומסחר",
};

/** Shared source credit (#66): Ralbad data incl. the quality work of its analytics team, partners and the regional safety managers' investigations. */
/** Public sources link to their publisher; internal Ralbad sources carry a general name only (#84). */
const SOURCE_URL: Record<string, string> = {
  authorities: "cbs.gov.il", streets: "cbs.gov.il", population: "cbs.gov.il", localities: "cbs.gov.il", ages: "cbs.gov.il", hatzav: "data.gov.il", roundabouts: "data.gov.il", signals: "data.gov.il",
  gis: "mapa.co.il", street_lengths: "mapa.co.il", taz_zones: "iroads.co.il", taz_data: "iroads.co.il", poi_schools: "data.gov.il", poi_bus: "data.gov.il", poi_elderly: "data.gov.il", poi_leisure: "data.gov.il",
};
const SRC_CREDIT = "מקור הנתונים: נתוני הרלב״ד (הרשות הלאומית לבטיחות בדרכים), לרבות עבודת שיפור איכות הנתונים של צוות האנליטיקה ברלב״ד; נתוני שותפים – משטרת ישראל, הלמ״ס, מכון גרטנר ומשרד התחבורה; ותחקירי מנהלי בטיחות אזוריים (מב״אים)";
const missingBox = (ids: string[]) =>
  `<div class="missing"><b>אין נתונים להצגה.</b><br/>חסר מקור נתונים: ${ids.map((i) => esc(SOURCE_LABEL[i] ?? i)).join(", ")}. אפשר להעלות אותו בלשונית <b>הגדרות</b>.</div>`;

const compare = (v: number | null, ref: number | null, tol = 0.1) =>
  v === null || ref === null ? "" : v > ref * (1 + tol) ? "גבוה" : v < ref * (1 - tol) ? "נמוך" : "דומה";
/** Comparison with a reference average, stating by how much: "גבוה בכ־25% (2 תאונות) מממוצע השנים ..." (#36, #46). */
const vsAvg = (v: number | null, ref: number | null, unit: string, tail: string) => {
  const d = compare(v, ref);
  if (!d || v === null || ref === null) return "";
  if (d === "דומה") return `דומה לממוצע ${tail}`;
  const abs = Math.abs(v - ref), p = ref > 0 ? ` בכ־${Math.round((abs / ref) * 100)}%` : "";
  return `${d}${p} (${Math.round(abs * 10) / 10} ${unit}) מממוצע ${tail}`;
};
/** Subtitle of the accident pages: the scope label is dropped for a locality, it is stated only for a regional council (#29, #38). */
const star = (r: R) => (r.meta?.highCommuting ? "*" : "");
const scopeSub = (r: R) => (r.regional ? `${r.meta.name} · ${r.scopeLabel}` : r.meta.name) + star(r);
/** Footnote of a high-commuting authority (#126); the flag is set by the server. */
const commNote = (r: R) => (r.meta?.highCommuting ? ` * רשות עם יוממות גבוהה: חלק ניכר מהנפגעים אינם תושבי הרשות${typeof r.meta.outsideCasualtiesPct === "number" ? ` (${Math.round(r.meta.outsideCasualtiesPct)}%)` : ""}.` : "");
/** The same footnote as a stand-alone note, for pages without a source note. */
const commBox = (r: R) => (r.meta?.highCommuting ? `<div class="note">${commNote(r).trim()}</div>` : "");
const natAll = (r: R) => (r.regional ? "כלל הדרכים בישראל" : "כלל הדרכים העירוניות בישראל");

let pageNo = 1;
function page(title: string, sub: string, body: string, r: R, extraClass = ""): string {
  const n = ++pageNo;
  const logo = n === 2 ? `<img class="alogo" src="/api/logo/${r.meta.code}" alt="" onerror="this.remove()"/>` : "";
  return `<section class="page ${extraClass}"><header class="ph"><div class="n">${String(n - 1).padStart(2, "0")}</div><div class="tt"><h2>${esc(title)}</h2><div class="sub">${esc(sub)}</div></div>${logo}</header>${body}</section>`;
}
/** Section label: the top of a page is the latest-year snapshot, below it come the multi-year trends. */
/** n colours evenly interpolated between two hex colours (age-group bars). */
const ramp = (from: string, to: string, n: number): string[] => {
  const c = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = c(from), b = c(to);
  return Array.from({ length: n }, (_, i) => "#" + a.map((v, k) => Math.round(v + ((b[k]! - v) * i) / Math.max(1, n - 1)).toString(16).padStart(2, "0")).join(""));
};
const sect = (t: string) => `<div class="sect">${t}</div>`;

/** Boxed notes of the comparison pages: how the groups are formed, the population basis and municipal changes that affect the series. */
function notesBox(r: R): string {
  const n = r.comparisonNotes;
  if (!n) return "";
  const li: string[] = [
    `קבוצת ההשוואה נקבעת לפי ״צורת רשות״ של הלמ״ס (מגזר וגודל). ${esc(n.sizeAnchor)}`,
    `השיעורים ל־10,000 תושבים מחושבים לפי ממוצע האוכלוסייה בשנים ${yrs(r)} (בשנות הפעילות בלבד ברשות שהוקמה באמצע התקופה).`,
    ...n.own.map((x: R) => `<b>${esc(x.name)}:</b> ${esc(x.text)}`),
    ...(n.inGroup.length ? [`ברשויות אחרות בקבוצה יש שינויים מוניציפליים או שברי סדרה באוכלוסייה: ${n.inGroup.map((x: R) => `<b>${esc(x.name)}</b> (${esc(x.kind)})`).join(", ")}. השיעור בהן מושפע מכך.`] : []),
    `ברשויות קטנות מקרה אחד משנה את השיעור משמעותית, ולכן יש להתייחס לדירוג בזהירות.`,
  ];
  return `<div class="card tint notesbox"><h3>חשוב לדעת: איך מחושבת ההשוואה</h3><ul class="sm">${li.map((x) => `<li>${x}</li>`).join("")}</ul>
    <div class="hint">מקור: ${esc(n.source)}.</div></div>`;
}

/** Page footnote: only page-specific remarks. The general source credit appears once, on the closing page (team review 13.12.2026). */
const srcNote = (_r: R, extra = "") => (extra.trim() ? `<div class="note">${extra.trim()}</div>` : "");
/** General caution next to the percentage-change badges (#117). */
const SMALL_NUMBERS = "אחוז שינוי גבוה ממספרים קטנים עלול להטעות: ברשות עם מעט תאונות, מקרה אחד משנה את האחוז משמעותית.";
const kpi = (v: string, l: string, cls = "") => `<div class="kpi${cls === "red" ? " dark" : ""}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
const natLabel = (r: R) => (r.regional ? "כלל הדרכים בישראל" : "דרכים עירוניות בישראל");
/** Keeps an age range such as "0–14" in left-to-right order inside Hebrew text. */
const rng2 = (s: string) => `<span class="nb">⁦${s}⁩</span>`;
const rng = (a: unknown, b: unknown) => `\u2066${a}\u00a0-\u00a0${b}\u2069`; // no-break spaces: a year range never wraps
const yrs = (r: R) => rng(r.meta.years[0], r.meta.years[r.meta.years.length - 1]);

export function renderBulletin(r: R): string {
  pageNo = 1;
  const m = r.meta, y0 = m.years[0], y1 = m.years[m.years.length - 1];
  const warn = m.warnings.length ? `<div class="warnbar no-print">⚠ ${m.warnings.map(esc).join("<br/>⚠ ")}</div>` : "";
  const logos = `<img class="mot" src="assets/mot.png" alt="משרד התחבורה והבטיחות בדרכים"/><img src="assets/ralbad.png" alt="הרשות הלאומית לבטיחות בדרכים"/>`;
  const issueYear = new Date(m.generatedAt).getFullYear();
  const cover = `<section class="page cover"><div class="blue"></div>
    <svg class="wave" viewBox="0 0 130 30" preserveAspectRatio="none"><path d="M0,12 C18,2 34,4 50,12 S86,26 104,16 S124,6 130,9 L130,30 L0,30 Z" fill="#fff"/></svg>
    <div class="logos-top"><img class="emblem" src="assets/emblem.png" alt="סמל המדינה"/><div class="alogo-box"><img src="/api/logo/${m.code}" alt="" onerror="this.parentElement.style.visibility='hidden'"/></div></div>
    <div class="titles"><div class="rule"></div><h1>עיקרי מגמות<br/>בבטיחות בדרכים<span class="auth">ב${esc(m.name)}</span><span class="yr">לשנת <b>${issueYear}</b></span></h1>
    <div class="rule" style="margin-top:4mm"></div><div class="basis">מבוסס על נתוני חמש השנים האחרונות<br/><b>${rng(y0 ?? "", y1 ?? "")}</b></div></div>
    <div class="logos-bottom">${logos}</div></section>`;
  const pages = [cover, pProfileR(r), pAccidentsR(r), pCasualtiesR(r)];
  const sfOk = !!r.sf && r.sf.authority.ksi >= 5; // too few casualties on urban roads -> no person-level pages
  if (sfOk) pages.push(pUsers(r)); else if (r.persons) pages.push(pPersons(r));
  if (r.smap?.base && !r.smap.missing) { pages.push(pStreetMap(r), ...pZoneMaps(r)); if (geoZones(r)) pages.push(pGeo(r, true)); } else pages.push(pGeo(r));
  if (r.regional) pages.push(pMatrix(r), pRoadHotspots(r)); else pages.push(pHotspots(r));
  pages.push(pRoadR(r), pPedestriansR(r));
  if (sfOk) pages.push(pPedDeep(r), pDrivers(r));
  pages.push(pRiskR(r), pPeersR(r), pRanking(r));
  // Treatment recommendations and in-depth annexes are left out of this edition (team review 13.12.2026): they need the full GIS integration first.
  // pRecs / pMicro stay in the code and can be switched back on here.
  pages.push(pAbout(r));
  return warn + pages.join("");
}

function pProfile(r: R): string {
  const p = r.profile, a = r.meta.name;
  const rel = p.religion;
  const body = `
  <div class="kpis">${kpi(fmt(p.population), "תושבים")}${kpi(fmt(p.areaKm2, 1), 'שטח (קמ"ר)')}${kpi(fmt(p.density), 'נפשות לקמ"ר')}${kpi(fmt(p.vehicles), "כלי רכב מנועיים")}${kpi(fmt(p.vehiclesPer1000), "כלי רכב ל־1,000 תושבים")}</div>
  <div class="card"><h3>התפלגות גילאים (% מהאוכלוסייה)</h3>
    ${columnChart(p.ages.map((x: R) => x.label), p.ages.map((x: R) => x.authority), p.ages.map((x: R) => x.national), { unit: "%", height: 200, width: 470 })}
    <div class="legend"><span><i style="background:${COLORS.primary}"></i>${esc(a)} (עמודה)</span><span><i class="ln"></i>ארצי (קו)</span></div></div>
  <div class="card"><h3>מאפיינים</h3><table class="t"><tbody>
    <tr><td>מעמד מוניציפלי</td><td>${esc(r.meta.status)}</td></tr>
    <tr><td>מגזר</td><td>${rel.jewsOthers !== null ? (rel.jewsOthers >= 50 ? `יהודי: ${pct(rel.jewsOthers, 1)} יהודים ואחרים` : `ערבי: ${pct(100 - rel.jewsOthers, 1)} ערבים`) : "—"}</td></tr>
    <tr><td>מדד חברתי־כלכלי (אשכול, 1–10)</td><td>${fmt(p.socioCluster)} מתוך 10</td></tr>
    <tr><td>מדד פריפריאליות (אשכול, 1–10)</td><td>${fmt(p.peripheryCluster)} מתוך 10</td></tr>
    <tr><td>גידול אוכלוסייה (ממוצע שנתי)</td><td>${pct(p.growthPct, 1)}</td></tr>
    <tr><td>גברים / נשים</td><td>${pct(p.malePct)} / ${p.malePct === null ? "—" : pct(100 - p.malePct)}</td></tr>
    ${r.zones && !r.zones.missing && r.zones.count ? `<tr><td>אזורי תנועה (מודל ארצי)</td><td>${r.zones.count}</td></tr>` : ""}
    ${p.settlements ? `<tr><td>יישובים במועצה</td><td>${p.settlements}</td></tr>` : ""}</tbody></table>
    </div>
  <div class="note">מקור: קובץ הרשויות המקומיות, הלמ״ס; התפלגות הגילאים: ${esc(p.agesSource)}. מפת הרשות מוצגת אחרי פרקי התאונות והנפגעים.</div>${commBox(r)}`;
  return page("פרופיל הרשות", `${a}${star(r)} · תחילת ${new Date(r.meta.generatedAt).getFullYear()}`, body, r);
}

function pAccidents(r: R): string {
  const a = r.accidents;
  if (a.missing) return page("תאונות דרכים", "דרכים עירוניות", missingBox(a.missing), r);
  const last = a.lastYear, fs = last.fatal + last.severe;
  const j = a.junction, jt = a.junctionTypes;
  const jtCard = jt ? `<div class="card"><h3>תאונות קטלניות וקשות בצמתים, לפי סוג הצומת (${jt.authority.total} תאונות)</h3>
    ${pairBars([{ label: "מרומזר", a: jt.authority.pct.signal, b: jt.national.pct.signal }, { label: "מעגל תנועה", a: jt.authority.pct.roundabout, b: jt.national.pct.roundabout },
      { label: "לא מרומזר", a: jt.authority.pct.other, b: jt.national.pct.other }], "%", true, 560, 38)}${legendAuth(r.meta.name, natLabel(r))}
    </div>` : "";
  const body = `
  <div class="kpis">${kpi(fmt(a.totals.fatal), `תאונות קטלניות (${a.years.length} שנים)`, "red")}${kpi(fmt(a.totals.severe), "תאונות קשות", "orange")}${kpi(fmt(a.totals.fatal + a.totals.severe), "קטלניות וקשות בסך הכול")}
  ${kpi(fmt(last.fatal), `קטלניות ב־${last.year}`)}${kpi(fmt(last.severe), `קשות ב־${last.year}`)}</div>
  <div class="card"><h3>תאונות קטלניות ותאונות קשות לפי שנה</h3>${groupedColumns(a.years, [
    { name: "קטלניות", color: COLORS.fatal, values: a.byYear.map((x: R) => x.fatal) }, { name: "קשות", color: COLORS.severe, values: a.byYear.map((x: R) => x.severe) }], { width: 470, height: jt ? 170 : 320 })}
  <div class="legend"><span><i style="background:${COLORS.fatal}"></i>תאונות קטלניות</span><span><i style="background:${COLORS.severe}"></i>תאונות קשות</span></div></div>
  <div class="insight">בשנת <b>${last.year}</b> אירעו <b>${last.fatal}</b> תאונות קטלניות ו־<b>${last.severe}</b> תאונות קשות (${fs} בסך הכול) – ${compare(fs, a.prevYearsAvgFS)} לממוצע בשנים ${rng(a.years[0], a.years[a.years.length - 2])} (${fmt(a.prevYearsAvgFS, 1)} בשנה).</div>
  <div class="cols">
   <div class="card"><h3>תאונות קטלניות (${yrs(r)})</h3><div>${j.fatal.notAt + j.fatal.at} תאונות. <b>${j.fatal.notAt}</b> לא בצומת, <b>${j.fatal.at}</b> בצומת.</div></div>
   <div class="card"><h3>תאונות קשות (${yrs(r)})</h3><div>${j.severe.notAt + j.severe.at} תאונות. <b>${j.severe.notAt}</b> לא בצומת, <b>${j.severe.at}</b> בצומת.</div></div></div>
  ${jtCard}
  <div class="insight">${pct(j.sharePct)} מהתאונות הקטלניות והקשות התרחשו בצמתים (${pct(j.nationalSharePct)} בדרכים העירוניות בישראל). כ־${pct(a.darkPct)} התרחשו בשעות החשיכה.</div>
  ${srcNote(r, `דרכים עירוניות בלבד.${jt ? " מעגל תנועה – תאונה בצומת עד 35 מ׳ ממעגל תנועה בשכבת משרד התחבורה; מרומזר – לפי תיק התאונה או שכבת הצמתים המרומזרים." : ""}${commNote(r)}`)}`;
  return page("תאונות דרכים", scopeSub(r), body, r);
}

function pCasualties(r: R): string {
  const c = r.casualties;
  if (c.missing) return page("נפגעים", "דרכים עירוניות", missingBox(c.missing), r);
  const lastY = r.meta.years[r.meta.years.length - 1];
  const lastCas = c.last.killed + c.last.severeInjured;
  const body = `
  <div class="kpis">${kpi(fmt(c.last.killed), `הרוגים ב־${lastY}`, "red")}${kpi(fmt(c.last.severeInjured), `פצועים קשה ב־${lastY}`, "orange")}${kpi(fmt(c.last.lightInjured), `פצועים קל ב־${lastY}*`)}${kpi(fmt(c.totals.killed), `הרוגים ב־${r.meta.years.length} שנים`)}${kpi(fmt(c.totals.severeInjured), "פצועים קשה")}</div>
  <div class="card"><h3>הרוגים ופצועים קשה ל־10,000 תושבים, לפי שנה</h3>${lineChart(r.meta.years, c.rate.map((x: R) => x.authority), c.rate.map((x: R) => x.national), { height: 170, width: 470 })}${legendAuth(r.meta.name, natLabel(r))}</div>
  <div class="card"><h3>הרוגים ופצועים קשה לפי שנה</h3>${groupedColumns(r.meta.years, [
    { name: "הרוגים", color: COLORS.fatal, values: c.byYear.map((x: R) => x.killed) }, { name: "פצועים קשה", color: COLORS.severe, values: c.byYear.map((x: R) => x.severeInjured) }], { height: 170, width: 470 })}
    <div class="legend"><span><i style="background:${COLORS.fatal}"></i>הרוגים</span><span><i style="background:${COLORS.severe}"></i>פצועים קשה</span></div></div>
  <div class="insight">ב־${lastY} נהרגו <b>${c.last.killed}</b> ונפצעו קשה <b>${c.last.severeInjured}</b> – ${compare(lastCas, c.prevYearsAvgCasualties)} לממוצע ב־${r.meta.years.length - 1} השנים הקודמות (${fmt(c.prevYearsAvgCasualties, 1)}).</div>
  <div class="insight">בממוצע נהרגו או נפצעו קשה <b>${fmt(c.avgRate, 2)}</b> בני אדם ל־10,000 תושבים בשנה – ${c.vsNationalPct !== null ? (c.vsNationalPct >= 0 ? "גבוה" : "נמוך") + ` בכ־${fmt(Math.abs(c.vsNationalPct))}% מהשיעור בדרכים העירוניות בישראל (${fmt(c.nationalAvgRate, 2)}).` : ""}</div>
  ${srcNote(r, `${r.meta.populationPerYearLoaded ? "" : "השיעורים מחושבים לפי האוכלוסייה העדכנית של הרשות בכל השנים. "}הנפגעים אינם בהכרח תושבי הרשות. * פצועים קלים בתאונות ת״ד בלבד.${commNote(r)}`)}`;
  return page("נפגעים", scopeSub(r), body, r);
}

// =====================================================================================================================
// Pages in the visual language of the reference bulletin (עלון_מגמות_חולון_2026-2.pdf): icon KPI cards, donut,
// 100% stacked bars, split columns, dark summary cards and bullet insight cards.
// =====================================================================================================================
const chips = (items: [string, string, boolean?, boolean?][]) => `<div class="legend">${items.map(([c, l, dash, line]) => `<span><i${line ? ' class="ln"' : ""} style="background:${dash ? "none" : c};${dash ? `border-top:.45mm dashed ${c};height:0;width:4mm;margin-top:1mm;border-radius:0` : ""}"></i>${esc(l)}</span>`).join("")}</div>`;
const csub = (t: string) => `<div class="csub">${t}</div>`;

/** Population shown to the public is rounded up by size (Ralbad rounding rules): ≤2,000 → 100; ≤20,000 → 1,000; ≤100,000 → 2,000; above → 2,500. */
function roundPopUp(n: number | null): number | null {
  if (n === null || n === undefined) return null;
  const step = n <= 2000 ? 100 : n <= 20000 ? 1000 : n <= 100000 ? 2000 : 2500;
  return Math.ceil(n / step) * step;
}

function pProfileR(r: R): string {
  const p = r.profile, a = r.meta.name, rel = p.religion, gy = new Date(r.meta.generatedAt).getFullYear();
  const popCard = `<div class="hero dark pop"><div class="hl">אוכלוסייה בסוף ${gy - 1}</div><div class="hv big">${fmt(roundPopUp(p.population))}</div>
    <div class="hs">מספר מעוגל כלפי מעלה*</div><div class="hs2">קצב גידול שנתי: ${pct(p.growthPct, 1)}</div><div class="hs2">${fmt(p.density)} נפשות לקמ״ר</div></div>`;
  const ld = p.land;
  const areaCard = `<div class="hero area"><div class="atxt"><div class="hl">שטח הרשות: ${fmt(p.areaKm2, 1)} קמ״ר</div>
    ${ld?.builtPct != null ? `<div class="hs"><b>${pct(ld.builtPct)}</b> שטח בנוי${ld.builtKm2 != null ? ` (${fmt(ld.builtKm2, 1)} קמ״ר)` : ""}</div>` : ""}
    ${ld?.residentialKm2 != null || ld?.industryKm2 != null ? `<div class="hs">${ld.residentialKm2 != null ? `מגורים ${fmt(ld.residentialKm2, 1)} קמ״ר` : ""}${ld.residentialKm2 != null && ld.industryKm2 != null ? " · " : ""}${ld.industryKm2 != null ? `תעשייה ${fmt(ld.industryKm2, 1)} קמ״ר` : ""}</div>` : ""}
    <div class="hs">כלי רכב מנועיים: <b>${fmt(p.vehicles)}</b> (${fmt(p.vehiclesPer1000)} ל־1,000 תושבים)</div></div>
    ${ld?.builtPct != null ? donut(ld.builtPct, 22) : donut(p.socioCluster === null ? null : p.socioCluster * 10, 22, p.socioCluster === null ? "—" : `${p.socioCluster}/10`)}</div>`;
  const agesCard = `<div class="card"><div class="chead"><h3>התפלגות גיל <span class="hint">(${esc(p.agesSource)})</span></h3>${chips([[COLORS.primary, `${a} (עמודה, % מהאוכלוסייה)`], [COLORS.mark, "ארצי (קו)", false, true]])}</div>
    ${marksChart(p.ages.map((x: R) => x.label), p.ages.map((x: R) => x.authority), p.ages.map((x: R) => x.national), { unit: "%", height: 112 })}</div>`;
  const sector = rel.jewsOthers !== null ? (rel.jewsOthers >= 50 ? `<b>יהודי</b>: יהודים ואחרים ${pct(rel.jewsOthers, 1)}` : `<b>ערבי</b>: ערבים ${pct(100 - rel.jewsOthers, 1)}`) : "—";
  const rs = p.relShares ?? {}, relParts = ([["יהודים", rs.jews], ["אחרים*", rs.others], ["מוסלמים", rs.muslims], ["נוצרים", rs.christians], ["דרוזים", rs.druze]] as [string, number | null][])
    .filter(([, v]) => v !== null && v >= 0.1).map(([l, v]) => `${l} <b>${pct(v, 1)}</b>`);
  const kvCard = `<div class="card"><h3>מאפיינים</h3>${keyvals([
    { k: "מעמד מוניציפלי:", v: esc(r.meta.status) }, { k: "מגזר:", v: sector, cap: "(הלמ״ס, 2024)" },
    ...(relParts.length ? [{ k: "דת:", v: relParts.join(" · "), cap: "(הלמ״ס, % מהתושבים הישראלים, 2024; *אחרים: נוצרים לא ערבים וחסרי סיווג דת)" }] : []),
    ...(p.commutersPct != null ? [{ k: "יוממות:", v: `${pct(p.commutersPct)} מהמועסקים עובדים מחוץ לרשות`, cap: `(הלמ״ס, סקר כוח אדם 2023${p.commutersNat != null ? `; ארצי ${pct(p.commutersNat)}` : ""})` }] : []),
    ...(p.migration != null ? [{ k: "מאזן הגירה 2020 - 2024:", v: `${p.migration >= 0 ? "+" : ""}${fmt(p.migration)} (${p.migrationPct >= 0 ? "+" : ""}${fmt(p.migrationPct, 1)}% מהאוכלוסייה)`, cap: "(הלמ״ס, מאזן הגירה ביישוב)" }] : []),
    { k: "מדד חברתי־כלכלי:", v: `אשכול ${fmt(p.socioCluster)} מתוך 10`, cap: "(הלמ״ס, 2021)" }, { k: "מדד פריפריאליות:", v: `אשכול ${fmt(p.peripheryCluster)} מתוך 10`, cap: "(הלמ״ס, 2020)" },
    { k: "גברים / נשים:", v: `${pct(p.malePct)} / ${p.malePct === null ? "—" : pct(100 - p.malePct)}`, cap: "(הלמ״ס, 2024)" },
    ...(p.settlements ? [{ k: "יישובים במועצה:", v: String(p.settlements) }] : r.zones && !r.zones.missing && r.zones.count ? [{ k: "אזורי תנועה (מודל ארצי):", v: String(r.zones.count) }] : []),
  ])}</div>`;
  const mapCard = r.map && !r.map.missing ? `<div class="card mapcard pmap"><div class="chead"><h3>מפת תאונות קטלניות וקשות</h3><span class="hint">${yrs(r)}${noDotsCity(r) ? "" : ` · ${mapCount(r.map)}`}</span></div>${miniMapSvg(r)}${mapLegend(r, "points")}</div>` : "";
  const body = `<div class="heros" style="grid-template-columns:1fr 1.15fr">${popCard}${areaCard}</div>${agesCard}${kvCard}${mapCard}
  <div class="note">* בסוף דצמבר ${gy - 1} היו ב${esc(a)} ${fmt(p.population)} תושבים (הלמ״ס, אומדן ארעי). המספר מעוגל כלפי מעלה: עד 2,000 תושבים ל־100 הקרובים, עד 20,000 ל־1,000, עד 100,000 ל־2,000, ומעל 100,000 ל־2,500.</div>${commBox(r)}`;
  return page("פרופיל הרשות", `${a}${star(r)} · תחילת ${gy}`, body, r);
}

function pAccidentsR(r: R): string {
  const a = r.accidents;
  if (a.missing) return page("תאונות דרכים", "דרכים עירוניות", missingBox(a.missing), r);
  const last = a.lastYear, fs = last.fatal + last.severe, j = a.junction;
  const heros = `<div class="heros">${hero({ icon: "crash", value: fmt(last.fatal), label: "תאונות קטלניות", sub: `בהן נהרגו ${fmt(last.killed)} בני אדם`, dark: true })}${hero({ icon: "car", value: fmt(last.severe), label: "תאונות קשות", sub: `בשנת ${last.year}` })}${hero({ icon: "crash", value: fmt(fs), label: "קטלניות וקשות", sub: `בשנת ${last.year}` })}</div>`;
  const split = (kind: string, notAt: number, at: number) => {
    const t = notAt + at, pn = t ? (notAt / t) * 100 : null, pa = t ? (at / t) * 100 : null;
    return `<div class="card"><h3>רוב התאונות ה${kind}</h3>${csub(`מתרחשות ${notAt >= at ? "לאורך הרחוב" : "בצמתים"} (${yrs(r)})`)}${splitCols([
      { pct: pn, icon: "alongRoad", label: "לא בצומת", count: notAt, dark: true }, { pct: pa, icon: "light", label: "בצומת", count: at }])}</div>`;
  };
  const trend = `<div class="card"><h3>תאונות קטלניות וקשות לפי שנה</h3>${stackedYears(a.years, a.byYear.map((x: R) => x.severe), a.byYear.map((x: R) => x.fatal), { height: 128, names: ["קשות", "קטלניות"] })}${chips([[COLORS.fatal, "קטלניות"], [COLORS.severe, "קשות"], ["#4a5578", "סך הכול (המספר מעל העמודה)"]])}</div>`;
  const ins = insights("bulb", [
    `בשנת <b>${last.year}</b> אירעו ב${esc(r.meta.name)} <b>${fs}</b> תאונות קטלניות וקשות – ${vsAvg(fs, a.prevYearsAvgFS, "תאונות", `השנים ${rng(a.years[0], a.years[a.years.length - 2])} (${fmt(a.prevYearsAvgFS, 1)} בשנה)`)}.`,
    `${pct(j.sharePct)} מהתאונות הקטלניות והקשות בשנים ${yrs(r)} התרחשו בצמתים ו־${pct(100 - (j.sharePct ?? 0))} לאורך הרחוב. ב${natAll(r)}, ${pct(j.nationalSharePct)} מהתאונות הקטלניות והקשות מתרחשות בצמתים.`,
    `כ־${pct(a.darkPct)} מהתאונות הקטלניות והקשות בשנים ${yrs(r)} התרחשו בשעות החשכה.`]);
  const body = `${sect(`תמונת מצב ${last.year}`)}${heros}${sect(`מגמות ${yrs(r)}`)}<div class="cols">${split("קטלניות", j.fatal.notAt, j.fatal.at)}${split("קשות", j.severe.notAt, j.severe.at)}</div>${trend}${ins}
  ${srcNote(r, `דרכים עירוניות בלבד. ${SMALL_NUMBERS}${commNote(r)}`)}`;
  return page("תאונות דרכים", scopeSub(r), body, r);
}

function pCasualtiesR(r: R): string {
  const c = r.casualties;
  if (c.missing) return page("נפגעים", "דרכים עירוניות", missingBox(c.missing), r);
  const lastY = r.meta.years[r.meta.years.length - 1], n = r.meta.years.length;
  const lastCas = c.last.killed + c.last.severeInjured;
  const heros = `<div class="heros" style="--n:2">${hero({ icon: "medical", value: fmt(c.last.killed), label: "הרוגים", sub: `בשנת ${lastY}`, dark: true, layout: "h" })}${hero({ icon: "wheelchair", value: fmt(c.last.severeInjured), label: "פצועים קשה", sub: `בשנת ${lastY}`, layout: "h" })}</div>`;
  const five = `<div class="sumcard dark five"><div class="stt">בחמש השנים<br/>${yrs(r)}</div><div class="sbig">${fmt(c.totals.killed)}</div><div class="ssub b">הרוגים</div><div class="sbig">${fmt(c.totals.severeInjured)}</div><div class="ssub b">פצועים קשה</div><div class="sfoot">ו־${fmt(c.light5 ?? c.last.lightInjured)} פצועים קל*</div></div>`;
  const rate = `<div class="card"><h3>הרוגים ופצועים קשה ל־<span class="bl">10,000 תושבים</span>, לפי שנה</h3>${marksChart(r.meta.years, c.rate.map((x: R) => x.authority), c.rate.map((x: R) => x.national), { decimals: 2, height: 150, valueColor: COLORS.primary })}
    ${chips([[COLORS.primary, `${r.meta.name} (עמודה)`], [COLORS.mark, `${natLabel(r)} (קו)`, false, true]])}</div>`;
  const stacked = `<div class="card"><h3>הרוגים ופצועים קשה לפי שנה</h3>${stackedYears(r.meta.years, c.byYear.map((x: R) => x.severeInjured), c.byYear.map((x: R) => x.killed), { height: 140, names: ["פצועים קשה", "הרוגים"] })}${chips([[COLORS.fatal, "הרוגים"], [COLORS.severe, "פצועים קשה"], ["#4a5578", "סך הכול (המספר מעל העמודה)"]])}</div>`;
  const ins = insights("bulb", [
    `בשנת <b>${lastY}</b> נהרגו <b>${c.last.killed}</b> בני אדם ב${esc(r.meta.name)} ונפצעו קשה <b>${c.last.severeInjured}</b> – ${vsAvg(lastCas, c.prevYearsAvgCasualties, "נפגעים", `השנים ${rng(r.meta.years[0], r.meta.years[n - 2])} (${fmt(c.prevYearsAvgCasualties, 1)} בשנה)`)}.`,
    `שיעור ההיפגעות החמורה (הרוגים ופצועים קשה) הממוצע הוא <b>${fmt(c.avgRate, 2)}</b> ל־10,000 תושבים בשנה${c.vsNationalPct !== null ? ` – ${c.vsNationalPct >= 0 ? "גבוה" : "נמוך"} בכ־${fmt(Math.abs(c.vsNationalPct))}% מהשיעור ב${natAll(r)} (${fmt(c.nationalAvgRate, 2)})` : ""}.`]);
  const body = `${sect(`תמונת מצב ${lastY}`)}${heros}${sect(`מגמות ${yrs(r)}`)}<div class="r3">${five}${rate}</div>${stacked}${ins}
  ${srcNote(r, `${r.meta.populationPerYearLoaded ? "" : "השיעורים מחושבים לפי האוכלוסייה העדכנית של הרשות בכל השנים. "}הנפגעים אינם בהכרח תושבי הרשות. * פצועים קלים בתאונות ת״ד בלבד. ${SMALL_NUMBERS}${commNote(r)}`)}`;
  return page("נפגעים", scopeSub(r), body, r);
}

function pRoadR(r: R): string {
  const d = r.road;
  if (d.missing) return page("מאפייני הדרך", "", missingBox(d.missing), r);
  const nw = d.network, name = r.meta.name, nat = natLabel(r);
  const P3 = ["#105194", "#369fd9", "#9acae8"], M3 = ["#7f9fc4", "#a9c4e0", "#d3e1ef"];
  const sp = d.speed.split;
  const speedCard = `<div class="card white"><div class="chead"><h3>מהירות מותרת בדרך <span class="hint">${d.speed.known} תאונות קטלניות וקשות שהמהירות בהן ידועה</span></h3></div>${stackRows([
    { label: name, segs: sp.a.map((v: number | null) => ({ v })) }, { label: nat, segs: sp.b.map((v: number | null) => ({ v })), muted: true }], P3, M3, ["עד 50 קמ״ש", "60 קמ״ש", "70 קמ״ש ומעלה"])}</div>`;
  const rt = d.roadType;
  const typeCard = `<div class="card white"><div class="chead"><h3>סוג הדרך <span class="hint">${rt.known} תאונות קטלניות וקשות שהסוג ידוע</span></h3></div>${stackRows([
    { label: name, segs: [{ v: rt.multiPct }, { v: rt.twoWayPct }, { v: rt.oneWayPct }] }, { label: nat, segs: [{ v: rt.national.multiPct }, { v: rt.national.twoWayPct }, { v: rt.national.oneWayPct }], muted: true }], P3, M3,
    ["מרובת מסלולים עם מפרדה", "דו־סטרית", "חד־סטרית"])}</div>`;
  const dark = `<div class="cols"><div class="sumcard dark"><div class="stt">תאונות קטלניות וקשות<br/>בשעות החשכה</div><div class="sbig">${pct(d.dark.pct)}</div><div class="ssub">מכלל התאונות הקטלניות והקשות</div></div>
    <div class="sumcard"><div class="stt">מצב התאורה במקום התאונה<br/>בתאונות בחשכה</div><div class="sbig sm">${fmt(d.dark.lightingWorked)} <small>תאונות עם תאורה פועלת</small></div><div class="ssub b">${fmt(d.dark.count - d.dark.lightingWorked - d.dark.lightingUnknown)} תאונות שהתאורה בהן לא פעלה או לא הייתה קיימת</div><div class="sfoot">על ${fmt(d.dark.lightingUnknown)} תאונות קטלניות וקשות בחשכה אין מידע על התאורה</div></div></div>`;
  const netCards = nw ? `<div class="cols"><div class="card"><h3>רשת הרחובות לפי מהירות מותרת (${fmt(nw.totalKm)} ק״מ)</h3>${hbars([{ label: "עד 30 קמ״ש", v: nw.speedPct.s30 }, { label: "40 קמ״ש", v: nw.speedPct.s40 }, { label: "50 קמ״ש", v: nw.speedPct.s50 }, { label: "60 קמ״ש ומעלה", v: nw.speedPct.s60 }], { unit: "%", decimals: 0, rowH: 22 })}</div>
    ${nw.lanesPct ? `<div class="card"><h3>רשת הרחובות לפי מספר נתיבים</h3>${hbars([{ label: "נתיב אחד", v: nw.lanesPct.l1 }, { label: "2 נתיבים", v: nw.lanesPct.l2 }, { label: "3 נתיבים ומעלה", v: nw.lanesPct.l3 }], { unit: "%", decimals: 0, rowH: 22 })}</div>` : ""}</div>` : "";
  const ins = insights("road", [
    `${pct(d.speed.upTo50Pct)} מהתאונות הקטלניות והקשות (שהמהירות המותרת בהן ידועה) אירעו בדרכים עד 50 קמ״ש; ${pct(d.speed.over60Pct)} בדרכים של 60 קמ״ש ומעלה (${pct(d.speed.nationalOver60Pct)} בדרכים העירוניות בישראל).`,
    `${pct(rt.multiPct)} מהתאונות הקטלניות והקשות אירעו בדרכים מרובות מסלולים עם מפרדה (${pct(rt.national.multiPct)} בדרכים העירוניות בישראל).`,
    d.dark.count ? `בתאונות הקטלניות והקשות בשעות החשכה שבהן מצב התאורה ידוע, התאורה במקום פעלה ב־${pct(d.dark.lightingWorked + (d.dark.count - d.dark.lightingWorked - d.dark.lightingUnknown) ? (d.dark.lightingWorked / (d.dark.count - d.dark.lightingUnknown)) * 100 : 100)} (${d.dark.lightingWorked} מתוך ${d.dark.count - d.dark.lightingUnknown}). על ${d.dark.lightingUnknown} תאונות קטלניות וקשות בחשכה אין מידע על התאורה.` : ""]);
  const body = `${speedCard}${typeCard}${dark}${netCards}${ins}${srcNote(r, `שדות הדרך בתיק התאונה, דרכים עירוניות בלבד. בכל שורה מוצגת התפלגות התאונות הקטלניות והקשות שבהן הנתון ידוע (${d.total} תאונות).${nw ? " רשת הרחובות: חברת מפה." : ""}`)}`;
  return page("מאפייני הדרך", `${r.meta.name} · תאונות קטלניות וקשות · ${yrs(r)}`, body, r);
}

function pPedestriansR(r: R): string {
  const p = r.pedestrians;
  if (p.missing) return page("הולכי רגל", "", missingBox(p.missing), r);
  const last = p.byYear[p.byYear.length - 1], dn = p.dayNight, name = r.meta.name, nat = natLabel(r);
  const heros = `<div class="heros" style="--n:2">${hero({ icon: "tomb", value: fmt(last.killed), label: "הרוגים", sub: `בתאונות פגיעה בהולך רגל, ${last.year}`, dark: true, layout: "h" })}${hero({ icon: "wheelchair", value: fmt(last.severe), label: "פצועים קשה", sub: `בתאונות פגיעה בהולך רגל, ${last.year}`, layout: "h" })}</div>`;
  const tot = r.accidents?.totals ? r.accidents.totals.fatal + r.accidents.totals.severe : null;
  const dn32 = `<div class="card donutcard"><h3>הולכי רגל נפגעו ב־<span class="bl">${pct(p.sharePct)}</span> מהתאונות הקטלניות והקשות</h3>${donut(p.sharePct, 27)}<div class="hint c">${fmt(p.accidents)} מתוך ${tot !== null ? fmt(tot) : "—"} תאונות, ${yrs(r)}<br/>ארצי (${nat}): ${pct(p.nationalSharePct)}</div></div>`;
  const yearly = `<div class="card"><h3>הולכי רגל הרוגים ופצועים קשה, לפי שנה</h3>${trendColumns(p.byYear.map((x: R) => x.year), p.byYear.map((x: R) => x.killed + x.severe), { height: 310 })}</div>`;
  const where = `<div class="card white"><div class="chead"><h3>היכן נפגעו הולכי רגל? <span class="hint">תאונות קטלניות וקשות, ${yrs(r)}</span></h3></div>${stackRows([
    { label: name, segs: [{ v: p.crossing.atPct }, { v: p.crossing.notAtPct }] }, { label: nat, segs: [{ v: p.crossing.nationalAtPct }, { v: p.crossing.nationalNotAtPct }], muted: true }],
    ["#369fd9", "#e3e8f0"], ["#a9d1ee", "#e3e8f0"], ["במעבר חצייה", "לא במעבר חצייה"])}<div class="note">מבוסס על ${p.crossing.known} תאונות שבהן מקום החצייה ידוע${p.accidents > p.crossing.known ? ` · <b>${p.accidents - p.crossing.known} לא ידוע</b> (בעיקר תאונות שבהן הולך הרגל לא חצה, או שהמשטרה לא רשמה את מקום החצייה)` : ""}.</div></div>`;
  const cl = p.crossingLighting;
  const extra = `<div class="cols"><div class="card"><h3>יום ולילה</h3><div class="mini"><div><b>${fmt(dn.day)}</b><span>ביום</span></div><div><b>${fmt(dn.night)}</b><span>בלילה</span></div><div><b>${pct(dn.nightPct)}</b><span>בלילה (${pct(dn.nationalNightPct)} ארצי)</span></div></div></div>
    <div class="card"><h3>תאורה במעברי חצייה בלילה (${cl.total})</h3>${cl.total ? hbars([{ label: "התאורה פעלה", v: cl.worked }, { label: "לא פעלה", v: cl.notWorking }, { label: "אין תאורה", v: cl.noLighting }, { label: "לא ידוע", v: cl.unknown }], { decimals: 0, rowH: 18 }) : `<div class="hint">לא היו פגיעות בלילה במעברי חצייה.</div>`}</div></div>`;
  const ins = insights("bulb", [
    `בשנים ${yrs(r)} אירעו ב${esc(name)} <b>${p.accidents}</b> תאונות קטלניות וקשות של פגיעה בהולך רגל – <b>${pct(p.sharePct)}</b> מכלל התאונות הקטלניות והקשות ברשות (בדרכים העירוניות בישראל: ${pct(p.nationalSharePct)}).`,
    `${pct(p.crossing.atPct)} מתאונות אלה (שמקום החצייה בהן ידוע) אירעו במעבר חצייה (בדרכים העירוניות בישראל: ${pct(p.crossing.nationalAtPct)}).`,
    `${pct(p.junctionPct)} מתאונות פגיעה בהולכי רגל התרחשו בצמתים, ו־${pct(100 - (p.junctionPct ?? 0))} לאורך הרחוב.`,
    `בכ־${pct(p.dartedPct)} מהמקרים הולך הרגל התפרץ אל הכביש או חצה כשהוא מוסתר.`]);
  const body = `${sect(`תמונת מצב ${last.year}`)}${heros}${sect(`מגמות ${yrs(r)}`)}<div class="cols">${dn32}${yearly}</div>${where}${extra}${ins}${srcNote(r, `פגיעה בהולך רגל לפי סוג התאונה; מיקום ההיפגעות לפי שדה מקום החצייה; התאורה לפי שדה התאורה בתיק. ${SMALL_NUMBERS}`)}`;
  return page("הולכי רגל", `תאונות פגיעה בהולכי רגל · ${name}`, body, r);
}

function pRiskR(r: R): string {
  const k = r.risk;
  if (k.missing) return page("קבוצות סיכון ומשתמשי דרך", "", missingBox(k.missing), r);
  const rk = k.rankings, sh = k.shares, name = r.meta.name;
  const rate = (x: R, unit: string) => (x?.value === null || x?.value === undefined ? "" : `${fmt(x.value, 1)} ${unit}`);
  const rank = (x: R) => (x?.rank ? `${quartileLight(x.quartile)} <b>מקום ${x.rank} מתוך ${x.of} בארץ</b>` : "");
  const card = (icon: IconName, value: string, label: string, x: R | null, unit: string, dark = false) =>
    hero({ icon, value, label, sub: x ? rate(x, unit) : undefined, sub2: x ? rank(x) : undefined, dark });
  const row1 = `<div class="heros">${card("people", fmt(k.over65), "נפגעים בני 65+", rk.age65, "ל־10,000 בני 65+ בשנה", true)}${card("scooter", fmt(k.electric), "נפגעים רוכבי כלים זעירים חשמליים", rk.ebikes, "ל־10,000 תושבים בשנה")}${card("ped", fmt(k.under20), "נפגעים בני 0–14", rk.age0_14, "ל־10,000 בני 0–14 בשנה")}</div>`;
  const row2 = `<div class="heros">${hero({ icon: "ped", value: fmt(k.pedestrians), label: "הולכי רגל נפגעים", sub: `${pct(k.pedestrianShare)} מכלל הנפגעים` })}${card("moto", fmt(k.motorcycles), "נפגעים רוכבי אופנוע", rk.motorcycles, "ל־10,000 תושבים בשנה")}${hero({ icon: "truck", value: fmt(k.trucks), label: "משאיות מעל 3.5 טון מעורבות", sub: `${pct(k.vehicleShare.truck, 1)} מכלי הרכב (${pct(k.vehicleShare.nationalTruck, 1)} ארצי)` })}</div>`;
  const sfa = r.sf?.authority?.ages, sfn = r.sf?.national?.ages;
  const pc = (c: number, t: number) => (t > 0 ? (c / t) * 100 : null);
  const fine = sfa && sfn && sfa.known >= 20;
  const P8 = ramp("#105194", "#d3e8f6", sfa?.labels.length ?? 12), M8 = ramp("#5f7fa8", "#e2e9f2", sfa?.labels.length ?? 12);
  const ageCard = fine
    ? `<div class="card white"><div class="chead"><h3>גיל הנפגעים <span class="hint">הרוגים ופצועים קשה בדרכים עירוניות ${yrs(r)}, מתוך הנפגעים שגילם ידוע (${sfa.known})</span></h3></div>${stackRows([
      { label: `נפגעים ב${name}`, segs: sfa.counts.map((c: number) => ({ v: pc(c, sfa.known) })) }, { label: "נפגעים – כלל הרשויות", segs: sfn.counts.map((c: number) => ({ v: pc(c, sfn.known) })), muted: true }], P8, M8, sfa.labels)}
      <div class="note">תושבי הרשות בני 65+: ${pct(sh.residents[2])} מהאוכלוסייה (${pct(sh.nationalResidents[2])} ארצי).</div></div>`
    : `<div class="card white"><div class="chead"><h3>גיל הנפגעים <span class="hint">הרוגים ופצועים, כל דרגות החומרה, מתוך הנפגעים שגילם ידוע</span></h3></div>${stackRows([
      { label: `נפגעים ב${name}`, segs: (sh.injured ?? [null, null, null]).map((v: number | null) => ({ v })) }, { label: `תושבי ${name}`, segs: sh.residents.map((v: number) => ({ v })) }, { label: "נפגעים – כלל הרשויות", segs: (sh.national ?? [null, null, null]).map((v: number | null) => ({ v })), muted: true }],
      ["#105194", "#369fd9", "#9acae8"], ["#7f9fc4", "#a9c4e0", "#d3e1ef"], ["0–14", "15–64", "65+"])}</div>`;
  const ins = insights("people", [
    `בשטח הרשות נפגעו <b>${fmt(k.over65)}</b> בני 65+ – ${pct(sh.injured?.[2])} מהנפגעים שגילם ידוע, לעומת ${pct(sh.residents[2])} מהתושבים (ארצי: ${pct(sh.national?.[2])}).`,
    `${fmt(k.electric)} נפגעים רכבו על אופניים או קורקינטים חשמליים – ${pct(k.electricShare, 1)} מהנפגעים (ארצי: ${pct(k.nationalElectricShare, 1)}).`,
    `${fmt(k.under20)} נפגעים היו בני 0–14 (${pct(sh.injured?.[0])} מהנפגעים שגילם ידוע, לעומת ${pct(sh.residents[0])} מהתושבים) ו־${fmt(k.pedestrians)} היו הולכי רגל (${pct(k.pedestrianShare)}).`,
    `מבין כלי הרכב המעורבים: ${pct(k.vehicleShare.motorcycle, 1)} אופנועים (ארצי: ${pct(k.vehicleShare.nationalMotorcycle, 1)}) ו־${pct(k.vehicleShare.truck, 1)} משאיות מעל 3.5 טון (ארצי: ${pct(k.vehicleShare.nationalTruck, 1)}).`]);
  const body = `${row1}${row2}${ageCard}${ins}${srcNote(r, `משרד התחבורה, מערכת "חצב" – תאונות לפי אזור מוניציפלי (data.gov.il), עדכון ${esc(k.updated)}. סכומי הנפגעים וההתפלגות לפי גיל: הרוגים ופצועים קשה בדרכים עירוניות, לפי נתוני הרלב״ד. הכרטיסים של אופנועים ומשאיות מבוססים על קובץ חצב הכולל את כל הדרכים ואת כל דרגות החומרה. שיעורי הגיל לפי אוכלוסיית קבוצת הגיל ברשות. מקום 1 = השיעור הנמוך ביותר.`)}`;
  return page("קבוצות סיכון ומשתמשי דרך", `הרוגים ופצועים קשה בדרכים עירוניות · ${rng("01/2021", esc(k.updated))}`, body, r);
}

/** Ranked list in the baseline's style: place, name, bar (green = best, red = worst, blue = this authority), value and population. */
const medianOf = (v: number[]) => { const a = [...v].sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2]! : (a[n / 2 - 1]! + a[n / 2]!) / 2) : null; };
function rankList(members: R[], selfCode: number, total: number, max: number, median: number | null = null): string {
  const sorted = [...members].sort((a: R, b: R) => a.rate - b.rate);
  const firstRate = Math.min(...sorted.map((x: R) => x.rate)), lastRate = max;
  const rows = sorted.map((x: R) => {
    const place = x.place ?? null;
    const cls = x.code === selfCode ? "me" : x.rate === firstRate ? "best" : x.rate === lastRate ? "worst" : "";
    return `<div class="rl ${cls}"><span class="rn">${place ?? ""}</span><span class="rt">${esc(x.name)}</span><span class="rbar"><i style="width:${Math.max(2, (x.rate / (max || 1)) * 100)}%"></i></span><b class="rv">${fmt(x.rate, 2)}</b><span class="rp">${fmt(roundPopUp(x.population), 0)}</span></div>`;
  });
  // Horizontal dashed line at the group median: before the first row whose rate is above it (the rows are ordered best to worst).
  if (median !== null) {
    const line = `<div class="rmed"><span>חציון הקבוצה ${fmt(median, 2)}</span></div>`;
    const at = sorted.findIndex((x: R) => x.rate > median);
    rows.splice(at < 0 ? rows.length : at, 0, line);
  }
  rows.unshift(`<div class="rl rhead"><span class="rn"></span><span class="rt"></span><span class="rbar"></span><b class="rv">שיעור</b><span class="rp">תושבים</span></div>`);
  return `<div class="rlist">${rows.join("")}</div>`;
}

function pPeersR(r: R): string {
  const p = r.peers;
  if (p.missing) return page("השוואה בין רשויות", "", missingBox(p.missing), r);
  const sortedM = [...p.members].sort((x: R, y: R) => y.rate - x.rate);
  const me = sortedM.findIndex((x: R) => x.code === r.meta.code);
  const shownMembers = sortedM.length <= 12 ? sortedM : sortedM.filter((_: R, i: number) => i < 3 || i >= sortedM.length - 3 || Math.abs(i - me) <= 2);
  const row = r.ranking && !r.ranking.missing ? r.ranking.severity?.[0] : null;
  const rankbox = row ? `<div class="sumcard dark rankbox"><div class="stt">בדירוג הארצי – כל ${row.nationalOf} ${row.nationalOf > 230 ? "הרשויות המקומיות" : r.regional ? "המועצות האזוריות" : "העיריות והמועצות המקומיות"} · ממוצע שנתי ${yrs(r)}</div>
    <div class="rb">${quartileLight(row.quartile, "v")}<div><div class="ssub">${esc(r.meta.name)}</div><div class="sbig">${row.nationalRank}<small> מתוך ${row.nationalOf}</small></div></div>
    <div><div class="ssub">ממוצע קבוצת ההשוואה</div><div class="sbig">${fmt(row.groupAvg, 2)}</div></div></div><div class="sfoot">${fmt(row.value, 2)} הרוגים ופצועים קשה ל־10,000 תושבים בשנה</div></div>` : "";
  const body = `
  <div class="cols"><div class="card tint"><h3>מה המדד?</h3><div class="sm">הרוגים ופצועים קשה על כל 10,000 תושבים בשנה, בממוצע לשנים ${yrs(r)}. למשל, ${fmt(p.value, 2)} פירושו שבכל שנה נהרגו או נפצעו קשה ${fmt(p.value, 2)} בני אדם על כל 10,000 תושבים ב${esc(r.meta.name)}. מקום 1 = השיעור הנמוך ביותר.</div></div>
  <div class="card tint"><h3>מול מי משווים, ולמה?</h3><div class="sm">${esc(r.meta.name)} נמצאת בקבוצה: <b>${esc(p.groupLabel)}</b> – ${p.size} רשויות. ${r.regional ? "ההשוואה היא לשאר המועצות האזוריות, כולל הדרכים הבין־עירוניות בשטחן." : "ההשוואה היא לרשויות מאותו מגזר ובגודל דומה, ולא לכלל הארץ."}</div></div></div>
  <div class="card"><div class="chead"><h3>בקבוצת ההשוואה: הרוגים ופצועים קשה ל־10,000 תושבים בשנה</h3><span class="rankn">מקום ${p.rank} מתוך ${p.rankOf}</span></div>
  ${rankList(shownMembers.slice().reverse().map((x: R) => ({ ...x, place: sortedM.length - sortedM.indexOf(x) })), r.meta.code, p.members.length, Math.max(...sortedM.map((x: R) => x.rate)), medianOf(p.members.map((x: R) => x.rate)))}
  ${shownMembers.length < p.members.length ? `<div class="note">מוצגות ${shownMembers.length} מתוך ${p.members.length} הרשויות בקבוצה: 3 הנמוכות, 3 הגבוהות והרשויות הקרובות ל${esc(r.meta.name)}.</div>` : ""}
  ${chips([["#2e9e5b", "המקום הראשון (השיעור הנמוך ביותר)"], ["#d64541", "המקום האחרון"], [COLORS.accent, r.meta.name]])}</div>
  ${rankbox}
  ${insights("chart", [
    `${esc(r.meta.name)} במקום <b>${p.rank}</b> מתוך <b>${p.rankOf}</b> בקבוצת ההשוואה${row ? ` ובמקום <b>${row.nationalRank}</b> מתוך ${row.nationalOf} בדירוג הארצי` : ""}.`,
    `המקום הראשון בקבוצה: ${esc(sortedM[sortedM.length - 1]?.name ?? "—")} (${fmt(sortedM[sortedM.length - 1]?.rate, 2)}); המקום האחרון: ${esc(sortedM[0]?.name ?? "—")} (${fmt(sortedM[0]?.rate, 2)}).`,
    `${p.pctVsGroup !== null ? `השיעור ב${esc(r.meta.name)} (${fmt(p.value, 2)}) ${p.pctVsGroup >= 0 ? "גבוה" : "נמוך"} בכ־${fmt(Math.abs(p.pctVsGroup))}% מממוצע הקבוצה (${fmt(p.groupAvg, 2)}).` : ""}`])}
  ${notesBox(r)}
  ${r.comparisonNotes ? "" : srcNote(r, `קבוצות ההשוואה לפי ״צורת יישוב״ של הלמ״ס (קובץ היישובים). השיעור = סך ההרוגים והפצועים קשה בדרכים העירוניות ${yrs(r)} חלקי האוכלוסייה בכל שנה, כפול 10,000. ברשויות קטנות השיעור תנודתי, כי מקרה אחד משנה אותו הרבה.`)}`;
  return page("השוואה בין רשויות", p.groupLabel + star(r), body, r);
}

// ---------- map (moved after the accident & casualty chapters; enlargeable, heat map, traffic zones) ----------
const SECTOR_COLOR: Record<string, string> = { general: "#90caf9", haredi: "#ffcc80", arab: "#a5d6a7", mixed: "#ce93d8", none: "#eceff1" };
const MAPC = { one: "#43a047", few: "#fbc02d", many: "#e53935" };
const RATE_SCALE = ["#fff5eb", "#fdd0a2", "#fd8d3c", "#d94801", "#7f2704"];

/** Residents above which the maps show no accident dots (research division rule: too busy in big cities); the leading junctions stay. */
export const noDotsCity = (r: R): boolean => (r.profile?.population ?? 0) > 100000;

/** Frame height of the points map (the map is 1000 units wide): tall enough for the in-map key, never taller than a page can hold. */
export const mapFrameH = (m: R): number => Math.min(700, Math.max(m.h, 340));

/** The accident map as in the Holon 2026 baseline report: pale-blue built-up area with an outline, major roads in grey, one dot per place
 *  (green 1, yellow 2-4, red 5+), numbered leading junctions, scale bar, north arrow and the key inside the map (top left). */
function pointsMapSvg(r: R): string {
  const m = r.map, FH = mapFrameH(m), k = Math.min(1, FH / m.h), tx = 1000 - m.w * k, ty = (FH - m.h * k) / 2;
  const cell = new Map<string, { x: number; y: number; n: number }>();
  for (const p of m.points.filter((q: R) => q.s !== "light")) {
    const key = `${Math.round(p.x / 14)}_${Math.round(p.y / 14)}`, c = cell.get(key);
    if (c) { c.x = (c.x * c.n + p.x) / (c.n + 1); c.y = (c.y * c.n + p.y) / (c.n + 1); c.n++; } else cell.set(key, { x: p.x, y: p.y, n: 1 });
  }
  const ks = Math.max(1, 0.8 / k) , rad = (n: number) => (n >= 5 ? 12 : n >= 2 ? 8.5 : 5.5), col = (n: number) => (n >= 5 ? MAPC.many : n >= 2 ? MAPC.few : MAPC.one);
  const dots = noDotsCity(r) ? "" : [...cell.values()].sort((a, b) => a.n - b.n).map((c) => `<circle cx="${c.x.toFixed(0)}" cy="${c.y.toFixed(0)}" r="${(rad(c.n) * ks).toFixed(1)}" fill="${col(c.n)}" fill-opacity=".95" stroke="#fff" stroke-width="${(1.6 * ks).toFixed(1)}"/>`).join("");
  const all = `${m.minor}${m.secondary}${m.major}`;
  const built = `<path d="${all}" fill="none" stroke="#8db3d9" stroke-width="31" stroke-linecap="round" stroke-linejoin="round"/><path d="${all}" fill="none" stroke="#dcebf8" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`;
  // street schematic over the pale built-up halo: minor streets thin, secondary and main streets heavier (white-cased); widths are corrected for the map scale
  const sw = (w: number) => (w / Math.max(k, 0.5)).toFixed(2);
  const roads = `<path d="${m.minor}" fill="none" stroke="#7f98b3" stroke-width="${sw(1.3)}" stroke-linecap="round"/>
    <path d="${m.secondary}" fill="none" stroke="#fff" stroke-width="${sw(4.6)}" stroke-linecap="round"/><path d="${m.secondary}" fill="none" stroke="#5f7f9f" stroke-width="${sw(2.6)}" stroke-linecap="round"/>
    <path d="${m.major}" fill="none" stroke="#fff" stroke-width="${sw(7)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${m.major}" fill="none" stroke="#2f4a6b" stroke-width="${sw(4.4)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const js = m.junctions.slice(0, 10).map((j: R) => `<circle cx="${j.x}" cy="${j.y}" r="${(14 * ks).toFixed(1)}" fill="${COLORS.ink}" stroke="#fff" stroke-width="${(3 * ks).toFixed(1)}"/><text x="${j.x}" y="${(j.y + 5.5 * ks).toFixed(1)}" text-anchor="middle" font-size="${(16 * ks).toFixed(1)}" font-weight="700" fill="#fff">${j.rank}</text>`).join("");
  const kmU = m.mpu ? (1000 / m.mpu) * k : 0, sx = 1000 - 26 - kmU, sy = FH - 24;
  const scale = kmU > 30 && kmU < 460 ? `<g font-size="14" fill="#293272"><path d="M${sx} ${sy}h${kmU}M${sx} ${sy - 5}v10M${sx + kmU} ${sy - 5}v10" stroke="#293272" stroke-width="2"/><text x="${sx + kmU / 2}" y="${sy - 9}" text-anchor="middle">1 ק״מ</text></g>` : "";
  const north = `<g transform="translate(${1000 - 34} 34)"><path d="M0 -20L8 7L0 2L-8 7Z" fill="#293272"/><text y="25" text-anchor="middle" font-size="15" font-weight="700" fill="#293272">צ</text></g>`;
  // key: built-up area, dot sizes, the leading junctions by name
  const jn = (r.hotspots?.junctions?.top ?? []) as R[], listed = m.junctions.slice(0, 10).filter((j: R) => jn[j.rank - 1]);
  const X = 335, bx = 10, by = 10, rowH = 21;
  // the key is mirrored in left-to-right reports: content starts at the left edge of its box
  const L = isLtr(), A = (x: number) => (L ? X + 22 - x : x), anc = L ? "start" : "end";
  let y = by + 24, key = `<text x="${A(X)}" y="${y}" text-anchor="${anc}" font-size="17" font-weight="800" fill="#105194">מקרא</text>`;
  y += 22; key += `<rect x="${L ? A(X) : X - 22}" y="${y - 14}" width="22" height="15" rx="2" fill="#dcebf8" stroke="#8db3d9" stroke-width="1.5"/><text x="${A(X - 30)}" y="${y - 1.5}" text-anchor="${anc}" font-size="14.5" fill="#293272">שטח בנוי (קירוב)</text>`;
  if (!noDotsCity(r)) { y += rowH + 4; key += `<text x="${A(X)}" y="${y - 2}" text-anchor="${anc}" font-size="13.5" fill="#293272">תאונות קטלניות וקשות באותו מקום</text>`;
 }
  if (listed.length) {
    y += rowH + 4; key += `<text x="${A(X)}" y="${y - 2}" text-anchor="${anc}" font-size="14.5" font-weight="800" fill="#105194">צמתים מובילים</text>`;
    for (const j of listed) {
      y += rowH; key += `<circle cx="${A(X - 9)}" cy="${y - 5}" r="9" fill="${COLORS.ink}"/><text x="${A(X - 9)}" y="${y - 0.5}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff">${j.rank}</text><text x="${A(X - 25)}" y="${y}" text-anchor="${anc}" font-size="14" fill="#293272">${rtlText(esc(String(jn[j.rank - 1].name).slice(0, 34)))}</text>`;
    }
  }
  const boxH = y - by + 12;
  return `<svg class="map" viewBox="0 0 1000 ${FH}" data-w="1000" data-h="${FH}" role="img" aria-label="מפת הרשות"><rect width="1000" height="${FH}" fill="#fff"/>
  <g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${k.toFixed(4)})">${built}${roads}${dots}${js}</g>${scale}${north}
  <g transform="scale(1.25)"><rect x="${bx}" y="${by}" width="${X - bx + 12}" height="${boxH}" rx="7" fill="#fff" fill-opacity=".94" stroke="#cfe0ee" stroke-width="1.5"/>${key}</g></svg>`;
}

type MapMode = "points" | "heat" | "rate" | "sector" | "emp";
export function mapSvg(r: R, mode: MapMode = "points"): string { return r.smap && !r.smap.missing && r.smap.base ? streetMapSvg(r, mode) : mode === "points" ? pointsMapSvg(r) : otherMapSvg(r, mode); }
/** The street map without its key strip (the PowerPoint slide shows the key as text next to the picture). */
export const streetMapOnlySvg = (r: R): string => streetMapSvg(r, "points", false);
/** Close-up street map of one traffic zone (big cities). */
export const zoneMapSvg = (r: R, z: R): string => streetMapSvg(r, "points", false, z);
/** The small accident map used inside the accident chapter. */
export const miniMapSvg = (r: R): string => pointsMapSvg(r);
/** Height of the street map including the key strip under it (the strip exists in the accident-points view only). */
export function streetMapH(r: R, mode: MapMode = "points"): number { const m = r.smap; return m.h + (mode === "points" ? keyStripH(r) : 0); }
const keyStripH = (r: R): number => 78 + Math.ceil(Math.min(10, ((r.hotspots?.junctions?.top ?? []) as R[]).length) / 2) * 25;

/** Full-page street map (#28, QA feedback of the research division): the whole street network of the city with the main streets named, the
 *  neighbouring cities and the roads around the city in grey, accident places, numbered leading junctions and the key in a strip below. */
function streetMapSvg(r: R, mode: MapMode, withStrip = true, sec?: R): string {
  const m = sec ?? r.smap, b = m.base as R, pts = mode === "points", H = m.h, L = isLtr(), A = (x: number) => (L ? 1000 - x : x), anc = L ? "start" : "end";
  const { zonesOn, zones, heat, dots } = overlays(r, m, mode);
  const foc = sec ? (m.zones as R[]).find((z) => z.taz === sec.focus) : null;
  const focus = foc ? `<path d="${foc.d}" fill="#7e57c2" fill-opacity=".07" stroke="#5e35b1" stroke-width="3.4" stroke-linejoin="round"/>` : "";
  const all = `${m.minor}${m.secondary}${m.major}`;
  const nb = `<path d="${b.nb.minor}" fill="none" stroke="#e6ebf1" stroke-width="1"/><path d="${b.nb.secondary}" fill="none" stroke="#d3dae3" stroke-width="1.6" stroke-linecap="round"/>
    <path d="${b.nb.major}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="${b.nb.major}" fill="none" stroke="#aab6c4" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  const tint = zonesOn ? "" : `<path d="${all}" fill="none" stroke="#e7f1fa" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>`;
  const own = `<path d="${m.minor}" fill="none" stroke="#9db0c5" stroke-width="1.5" stroke-linecap="round"/>
    <path d="${m.secondary}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="${m.secondary}" fill="none" stroke="#6f8aa6" stroke-width="2.8" stroke-linecap="round"/>
    <path d="${m.major}" fill="none" stroke="#fff" stroke-width="7.4" stroke-linecap="round" stroke-linejoin="round"/><path d="${m.major}" fill="none" stroke="#3c5878" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const places = (b.places as R[]).map((p) => `<text x="${p.x}" y="${p.y}" text-anchor="middle" font-size="13" font-weight="500" fill="#293272" fill-opacity=".6" stroke="#fff" stroke-opacity=".7" stroke-width="2.4" paint-order="stroke">${rtlText(esc(p.t))}</text>`).join("");
  const labels = (b.labels as R[]).map((l) => `<text transform="translate(${l.x} ${l.y}) rotate(${l.a})" dy="5" text-anchor="middle" font-size="17" font-weight="700" fill="#1e2a63" stroke="#fff" stroke-width="4.5" paint-order="stroke" stroke-linejoin="round">${rtlText(esc(l.t))}</text>`).join("");
  const js = m.junctions.slice(0, 10).map((j: R) => `<circle cx="${j.x}" cy="${j.y}" r="15" fill="${COLORS.ink}" stroke="#fff" stroke-width="3"/><text x="${j.x}" y="${j.y + 5.8}" text-anchor="middle" font-size="16.5" font-weight="700" fill="#fff">${j.rank}</text>`).join("");
  const kmU = m.mpu ? 1000 / m.mpu : 0, step = kmU >= 150 ? 1 : 0.5, su = kmU * step, sx = 960 - su, sy = H - 26;
  const furniture = `${su > 30 && su < 480 ? `<g font-size="15" fill="#293272" stroke="#fff" stroke-width="3" paint-order="stroke"><path d="M${sx} ${sy}h${su}M${sx} ${sy - 6}v12M${sx + su} ${sy - 6}v12" stroke="#293272" stroke-width="2.4"/><text x="${sx + su / 2}" y="${sy - 10}" text-anchor="middle" stroke="none">${step === 1 ? "1 ק״מ" : "500 מטר"}</text></g>` : ""}
    <g transform="translate(${L ? 960 : 44} 52)"><path d="M0 -26L11 10L0 3L-11 10Z" fill="#293272"/><text y="32" text-anchor="middle" font-size="16" font-weight="700" fill="#293272">צפון</text></g>`;
  let strip = "", SH = H;
  if (pts && withStrip) {
    // key strip under the map: line classes, accident dots, then the leading junctions by name in two columns
    const jn = (r.hotspots?.junctions?.top ?? []) as R[], listed = m.junctions.slice(0, 10).filter((j: R) => jn[j.rank - 1]);
    const sh = keyStripH(r); SH = H + sh;
    let k = `<rect x="0" y="${H}" width="1000" height="${sh}" fill="#f6f9fc"/><path d="M0 ${H}h1000" stroke="#cfe0ee" stroke-width="2"/>`;
    const y1 = H + 34; let x = 985;
    const item = (draw: (cx: number) => string, label: string) => { const w = 10 + label.length * 8.6; k += draw(x); k += `<text x="${A(x - 38)}" y="${y1 + 5}" text-anchor="${anc}" font-size="15" fill="#293272">${rtlText(esc(label))}</text>`; x -= 38 + w + 22; };
    const line = (c: string, w: number) => (cx: number) => `<path d="M${A(cx)} ${y1}h${L ? 30 : -30}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    item(line("#3c5878", 5), "רחוב ראשי"); item(line("#6f8aa6", 3), "רחוב משני"); item(line("#aab6c4", 3.4), "כבישים סביב העיר");
    if (!noDotsCity(r)) {
      item((cx) => `<circle cx="${A(cx - 15)}" cy="${y1}" r="8" fill="${MAPC.one}" stroke="#fff" stroke-width="1.5"/>`, "תאונה קטלנית או קשה");
      item((cx) => `<circle cx="${A(cx - 15)}" cy="${y1}" r="10" fill="${MAPC.few}" stroke="#fff" stroke-width="1.5"/>`, "2–4 באותו מקום");
      item((cx) => `<circle cx="${A(cx - 15)}" cy="${y1}" r="12" fill="${MAPC.many}" stroke="#fff" stroke-width="1.5"/>`, "5+");
    }
    if (listed.length) {
      k += `<text x="${A(985)}" y="${H + 68}" text-anchor="${anc}" font-size="15.5" font-weight="800" fill="#105194">צמתים מובילים</text>`;
      listed.forEach((j: R, i: number) => {
        const col = i % 2, row = Math.floor(i / 2), cx0 = col ? 490 : 985, yy = H + 96 + row * 25;
        k += `<circle cx="${A(cx0 - 10)}" cy="${yy - 5}" r="10" fill="${COLORS.ink}"/><text x="${A(cx0 - 10)}" y="${yy - 0.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">${j.rank}</text><text x="${A(cx0 - 28)}" y="${yy}" text-anchor="${anc}" font-size="14.5" fill="#293272">${rtlText(esc(String(jn[j.rank - 1].name).slice(0, 38)))}</text>`;
      });
    }
    strip = k;
  }
  return `<svg class="map" viewBox="0 0 1000 ${SH}" data-w="1000" data-h="${SH}" role="img" aria-label="מפת הרשות"><rect width="1000" height="${H}" fill="#fff"/>
  <defs><clipPath id="mclip"><rect width="1000" height="${H}"/></clipPath></defs><g clip-path="url(#mclip)">${nb}${tint}${zonesOn ? zones : ""}${own}${zonesOn ? "" : zones}${focus}${heat}${dots}${labels}${places}${pts || mode === "heat" ? js : ""}${furniture}</g>${strip}</svg>`;
}
/** Close-up pages of the traffic zones with the most fatal and severe accidents (big cities only; the rest on request). */
function pZoneMaps(r: R): string[] {
  const sec = r.smap?.sectors;
  if (!sec?.list?.length) return [];
  const cards = (sec.list as R[]).map((z, i) => {
    const nm = esc(String(z.name).replace(/^[^:]*:\s*/, ""));
    return `<div class="card mapcard zmap"><div class="chead"><h3>${i + 1}. אזור תנועה <span>${nm}</span></h3><span class="hint">${z.fs} תאונות קטלניות וקשות באזור</span></div>${streetMapSvg(r, "points", false, z)}</div>`;
  });
  const rest = Math.max(0, sec.total - sec.list.length);
  const out: string[] = [];
  for (let i = 0; i < cards.length; i += 2) {
    const last = i + 2 >= cards.length;
    out.push(page("מפות אזורי תנועה", `${r.meta.name} · ${yrs(r)}`, `${cards.slice(i, i + 2).join("")}${last ? `<div class="note">מוצגים ${sec.list.length} אזורי התנועה עם מספר התאונות הקטלניות והקשות הגבוה ביותר. מפות של שאר אזורי התנועה${rest ? ` (${rest} אזורים נוספים עם תאונות)` : ""} זמינות לפי בקשה. המספרים בעיגולים כהים הם הצמתים המובילים (המקרא במפת הרשות). מסגרת סגולה = גבול אזור התנועה.</div>` : ""}`, r, "mappage"));
  }
  return out;
}
/** Overlays shared by the small map and the street map: traffic zones (thematic), heat map, accident dots. */
function overlays(r: R, m: R, mode: "points" | "heat" | "rate" | "sector" | "emp") {
  const zr = new Map<number, R>((r.zones?.rows ?? []).map((z: R) => [z.taz, z]));
  const rates = [...zr.values()].map((z: R) => z.injPer1000).filter((v: number | null) => v !== null).sort((a: number, b: number) => a - b);
  const qcut = (v: number) => { const i = rates.findIndex((x: number) => x >= v); return Math.min(4, Math.floor(((i < 0 ? rates.length - 1 : i) / Math.max(1, rates.length)) * 5)); };
  const emps = [...zr.values()].map((z: R) => z.emp / Math.max(0.05, 1)).sort((a: number, b: number) => a - b);
  const ecut = (v: number) => { const i = emps.findIndex((x: number) => x >= v); return Math.min(4, Math.floor(((i < 0 ? emps.length - 1 : i) / Math.max(1, emps.length)) * 5)); };
  const fill = (taz: number) => {
    const z = zr.get(taz); if (!z) return "none";
    if (mode === "rate") return z.injPer1000 === null ? "#eceff1" : RATE_SCALE[qcut(z.injPer1000)];
    if (mode === "sector") return SECTOR_COLOR[z.sector] ?? "#eceff1";
    if (mode === "emp") return ["#f3e5f5", "#ce93d8", "#ab47bc", "#7b1fa2", "#4a148c"][ecut(z.emp)];
    return "none";
  };
  const zonesOn = mode === "rate" || mode === "sector" || mode === "emp";
  const zones = (m.zones ?? []).map((z: R) => `<path d="${z.d}" fill="${fill(z.taz)}" fill-opacity="${zonesOn ? 0.75 : 0}" stroke="#7e57c2" stroke-width="${zonesOn ? 1.6 : 1}" stroke-opacity="${zonesOn ? 0.9 : 0.35}" stroke-dasharray="${zonesOn ? "" : "4 4"}"/>`).join("");
  const heat = mode === "heat"
    ? `<defs><filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs><g filter="url(#blur)">${m.points.map((p: R) => `<circle cx="${p.x}" cy="${p.y}" r="${p.s === "light" ? 9 : 13}" fill="#e53935" fill-opacity="${p.s === "light" ? 0.16 : 0.32}"/>`).join("")}</g>`
    : "";
  // points mode = the bulletin's colourful map: accidents at the same place are merged into one dot, coloured by their number
  // (green 1, yellow 2-4, red 5+; a dark ring marks a place with a fatal accident), over a pale-blue built-up halo.
  const cluster = () => {
    const cell = new Map<string, { x: number; y: number; n: number; fatal: boolean }>();
    for (const p of m.points.filter((q: R) => q.s !== "light")) {
      const k = `${Math.round(p.x / 14)}_${Math.round(p.y / 14)}`, c = cell.get(k);
      if (c) { c.x = (c.x * c.n + p.x) / (c.n + 1); c.y = (c.y * c.n + p.y) / (c.n + 1); c.n++; c.fatal ||= p.s === "fatal"; } else cell.set(k, { x: p.x, y: p.y, n: 1, fatal: p.s === "fatal" });
    }
    return [...cell.values()].sort((a, b) => a.n - b.n);
  };
  const dsc = m.points.length > 700 ? 0.6 : m.points.length > 400 ? 0.72 : 1; // dense cities: smaller dots keep the streets readable
  const dots = noDotsCity(r) ? "" : mode === "points"
    ? cluster().map((c) => `<circle cx="${c.x.toFixed(0)}" cy="${c.y.toFixed(0)}" r="${((c.n >= 5 ? 11 : c.n >= 2 ? 8.5 : 6) * dsc).toFixed(1)}" fill="${c.n >= 5 ? MAPC.many : c.n >= 2 ? MAPC.few : MAPC.one}" fill-opacity=".9" stroke="${c.fatal ? "#293272" : "#fff"}" stroke-width="${c.fatal ? 2.6 : 1.4}"/>${c.n >= 2 ? `<text x="${c.x.toFixed(0)}" y="${(c.y + 4).toFixed(0)}" text-anchor="middle" font-size="${c.n >= 5 ? 12 : 10}" font-weight="700" fill="${c.n >= 5 ? "#fff" : "#293272"}">${c.n}</text>` : ""}`).join("")
    : zonesOn ? m.points.filter((p: R) => p.s !== "light").map((p: R) => p.s === "fatal"
      ? `<circle cx="${p.x}" cy="${p.y}" r="7" fill="${COLORS.fatal}" stroke="#fff" stroke-width="1.5"/>`
      : `<circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${COLORS.severe}" stroke="#fff" stroke-width="1"/>`).join("") : "";
  return { zonesOn, zones, heat, dots };
}

function otherMapSvg(r: R, mode: "points" | "heat" | "rate" | "sector" | "emp"): string {
  const m = r.map;
  const { zonesOn, zones, heat, dots } = overlays(r, m, mode);
  const allPaths = `${m.minor}${m.secondary}${m.major}`;
  const halo = mode === "points" ? `<path d="${allPaths}" fill="none" stroke="#d3e6f6" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>` : "";
  const kmU = m.mpu ? 1000 / m.mpu : 0, sx = m.w - 24 - kmU, sy = m.h - 22;
  const furniture = mode === "points" ? `${kmU > 40 && kmU < m.w / 2 ? `<g font-size="13" fill="#293272"><path d="M${sx} ${sy}h${kmU}M${sx} ${sy - 5}v10M${sx + kmU} ${sy - 5}v10" stroke="#293272" stroke-width="2"/><text x="${sx + kmU / 2}" y="${sy - 9}" text-anchor="middle">1 ק״מ</text></g>` : ""}
    <g transform="translate(34 ${m.h > 120 ? 42 : 30})"><path d="M0 -22L9 8L0 2L-9 8Z" fill="#293272"/><text y="26" text-anchor="middle" font-size="14" font-weight="700" fill="#293272">צפון</text></g>` : "";
  const js = m.junctions.slice(0, 10).map((j: R) => `<circle cx="${j.x}" cy="${j.y}" r="15" fill="${COLORS.ink}" stroke="#fff" stroke-width="3"/><text x="${j.x}" y="${j.y + 6}" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">${j.rank}</text>`).join("");
  return `<svg class="map" viewBox="0 0 ${m.w} ${m.h}" data-w="${m.w}" data-h="${m.h}" role="img" aria-label="מפת הרשות"><rect width="${m.w}" height="${m.h}" fill="#f6f9fc"/>
  ${halo}${zonesOn ? zones : ""}<path d="${m.minor}" fill="none" stroke="${mode === "points" ? "#b9cfe3" : "#dbe3eb"}" stroke-width="1"/><path d="${m.secondary}" fill="none" stroke="${mode === "points" ? "#8fa9c4" : "#c3ced9"}" stroke-width="1.6" stroke-linecap="round"/>
  <path d="${m.major}" fill="none" stroke="${mode === "points" ? "#5f7f9f" : "#8b99a8"}" stroke-width="3" stroke-linecap="round"/>${zonesOn ? "" : zones}${heat}${dots}${js}${furniture}</svg>`;
}

/** Background-layer credit shown under every map (#79, #80). */
const MAP_CREDIT = `<div class="mapcredit" style="font-size:2.6mm;color:#5f7f9f;margin-top:.6mm">© שכבות רקע: חברת מפה</div>`;
/** Accident count line of the maps: states the total and that all accidents with a known location are shown (#68). */
const mapCount = (m: R, sentence = false) => {
  const n = m.pointsShown, t = Math.max(m.fsTotal ?? m.pointsTotal, n);
  const body = n >= t ? `כל ${t} התאונות הקטלניות והקשות מוצגות במפה` : `${t} תאונות קטלניות וקשות; ${n} מהן עם מיקום מוצגות במפה`;
  return sentence ? `${body}.` : body;
};
export function mapLegend(r: R, mode: string): string { return mapLegendBase(r, mode) + MAP_CREDIT; }
function mapLegendBase(r: R, mode: string): string {
  const base = `<span><i style="background:${COLORS.fatal};border-radius:50%"></i>תאונה קטלנית</span><span><i style="background:${COLORS.severe};border-radius:50%"></i>תאונה קשה</span><span><i style="background:${COLORS.ink};border-radius:50%"></i>צמתים מובילים (1–10)</span>`;
  if (mode === "heat") return `<div class="legend"><span><i style="background:linear-gradient(90deg,#fde0dd,#e53935)"></i>ריכוז תאונות קטלניות וקשות</span><span><i style="background:${COLORS.ink};border-radius:50%"></i>צמתים מובילים</span></div>`;
  if (mode === "rate") return `<div class="legend">${RATE_SCALE.map((c, i) => `<span><i style="background:${c}"></i>${["נמוך", "", "", "", "גבוה"][i]}</span>`).join("")}<span>תאונות קטלניות וקשות ל־1,000 תושבים בשנה, לפי אזור תנועה</span></div>`;
  if (mode === "sector") return `<div class="legend">${["general", "haredi", "arab", "mixed"].map((k) => `<span><i style="background:${SECTOR_COLOR[k]}"></i>${({ general: "חברה כללית", haredi: "חברה חרדית", arab: "חברה ערבית", mixed: "מעורב" } as Record<string, string>)[k]}</span>`).join("")}<span>אוכלוסייה עיקרית באזור התנועה</span></div>`;
  if (mode === "emp") return `<div class="legend"><span><i style="background:linear-gradient(90deg,#f3e5f5,#4a148c)"></i>מספר המועסקים באזור התנועה (מוקדי תעסוקה)</span></div>`;
  if (mode === "points") return "";
  return `<div class="legend">${base}${r.map.zones?.length ? `<span><i style="border:1px dashed #7e57c2;background:none"></i>גבול אזור תנועה</span>` : ""}</div>`;
}

function pMap(r: R): string {
  const m = r.map;
  if (!m || m.missing) return page("מפת הרשות", "", missingBox(m?.missing ?? ["gis"]), r);
  const hasZones = (m.zones?.length ?? 0) > 0 && r.zones && !r.zones.missing;
  const modes: [string, string][] = [["points", "תאונות קטלניות וקשות"], ["heat", "מפת חום"], ...(hasZones ? [["rate", "שיעור לפי אזור תנועה"], ["sector", "אוכלוסייה עיקרית"], ["emp", "מוקדי תעסוקה"]] as [string, string][] : [])];
  const body = `
  <div class="mapbar no-print">${modes.map(([k, l], i) => `<button class="mapmode${i === 0 ? " active" : ""}" data-mode="${k}">${l}</button>`).join("")}<button class="mapzoom secondary">⤢ הגדלה</button></div>
  <div class="card mapcard"><div class="mapholder" data-mode="points">${mapSvg(r, "points")}</div><div class="maplegend">${mapLegend(r, "points")}</div>
  <div class="note">${mapCount(m, true)} מפת החום כוללת את התאונות הקטלניות והקשות בלבד. רשת הרחובות: חברת מפה; אזורי תנועה: מודל ארצי, נתיבי ישראל. מפה סכמטית להמחשה בלבד.</div></div>
  <div class="insight">המספרים על המפה הם הצמתים המובילים בעמוד הבא. ${hasZones ? "אפשר להחליף תצוגה: מפת חום, שיעור תאונות לפי אזור תנועה, אוכלוסייה עיקרית ומוקדי תעסוקה." : "אפשר לעבור למפת חום."} לחיצה על "הגדלה" פותחת את המפה במסך מלא עם זום.</div>`;
  return page("מפת הרשות", `${r.meta.name} · ${yrs(r)}`, body, r, "mappage");
}

const geoZones = (r: R): boolean => { const m = r.map, z = r.zones; return !!m && !m.missing && (m.zones?.length ?? 0) > 0 && !!z && !z.missing && !!z.applicable; };

/** Dedicated full-page street map (display modes and zoom are available in the on-screen version). */
function pStreetMap(r: R): string {
  const m = r.map, hasZones = geoZones(r);
  const modes: [string, string][] = [["points", "תאונות קטלניות וקשות"], ["heat", "מפת חום"], ...(hasZones ? [["rate", "שיעור לפי אזור תנועה"], ["sector", "אוכלוסייה עיקרית"], ["emp", "מוקדי תעסוקה"]] as [string, string][] : [])];
  const body = `
  <div class="mapbar no-print">${modes.map(([k, l], i) => `<button class="mapmode${i === 0 ? " active" : ""}" data-mode="${k}">${l}</button>`).join("")}<button class="mapzoom secondary">⤢ הגדלה</button></div>
  <div class="card mapcard bigmap"><div class="mapholder" data-mode="points">${mapSvg(r, "points")}</div><div class="maplegend">${mapLegend(r, "points")}</div>
  <div class="note">${noDotsCity(r) ? "ביישובים מעל 100,000 תושבים נקודות התאונות אינן מוצגות על המפה, כדי שתישאר קריאה." : mapCount(m, true)} המספרים על המפה הם הצמתים המובילים, ושמותיהם במקרא מתחת למפה. רשת הרחובות והכבישים: חברת מפה. מפה סכמטית להמחשה בלבד.</div></div>`;
  return page("מפת הרשות", `${r.meta.name} · ${yrs(r)}`, body, r, "mappage");
}

/** Geographic mapping page: the accident map (half a page), the ten traffic zones with the most accidents, and a thematic map of all zones. */
function pGeo(r: R, noMap = false): string {
  const m = r.map;
  if (!m || m.missing) return page("מיפוי גיאוגרפי", "", missingBox(m?.missing ?? ["gis"]), r);
  const z = r.zones, hasZones = (m.zones?.length ?? 0) > 0 && z && !z.missing && z.applicable;
  const modes: [string, string][] = [["points", "תאונות קטלניות וקשות"], ["heat", "מפת חום"], ...(hasZones ? [["rate", "שיעור לפי אזור תנועה"], ["sector", "אוכלוסייה עיקרית"], ["emp", "מוקדי תעסוקה"]] as [string, string][] : [])];
  const mapCardHtml = `
  <div class="mapbar no-print">${modes.map(([k, l], i) => `<button class="mapmode${i === 0 ? " active" : ""}" data-mode="${k}">${l}</button>`).join("")}<button class="mapzoom secondary">⤢ הגדלה</button></div>
  <div class="card mapcard geomap"><div class="mapholder" data-mode="points">${mapSvg(r, "points")}</div><div class="maplegend">${mapLegend(r, "points")}</div>
  <div class="note">${mapCount(m, true)} המספרים על המפה הם הצמתים המובילים בעמוד הבא. רשת הרחובות: חברת מפה. מפה סכמטית להמחשה בלבד.</div></div>`;
  let zonesHtml = "";
  if (hasZones) {
    const top = [...z.rows].sort((a: R, b: R) => b.fsAccidents - a.fsAccidents).slice(0, 10);
    const zn = (x: R) => esc(String(x.name).replace(/^[^:]*:\s*/, ""));
    zonesHtml = `<div class="cols geozones${noMap ? " stack" : ""}">
    <div class="card"><h3>10 אזורי התנועה עם מספר התאונות הגבוה ביותר</h3>
      <table class="t sm"><thead><tr><th>#</th><th>אזור תנועה</th><th class="num ctr">תאונות קטלניות וקשות</th><th class="num ctr">תאונות קטלניות וקשות ל־1,000 תושבים בשנה</th></tr></thead><tbody>
      ${top.map((x: R, i: number) => `<tr><td class="rk">${i + 1}</td><td>${zn(x)}</td><td class="num ctr">${x.fsAccidents}</td><td class="num ctr">${x.injPer1000 === null ? "—" : fmt(x.injPer1000, 2)}</td></tr>`).join("")}
      </tbody></table></div>
    <div class="card mapinset"><h3>שיעור תאונות לפי אזור תנועה</h3>${mapSvg(r, "rate")}<div class="maplegend">${mapLegend(r, "rate")}</div><div class="note">אזור תנועה הוא יחידת תכנון של משרד התחבורה ונתיבי ישראל (${z.count} אזורים ב${esc(r.meta.name)}). השיעורים לפי אוכלוסיית האזור, ולכן באזורים קטנים הם תנודתיים.</div></div></div>`;
  }
  const body = `${noMap ? "" : mapCardHtml}${zonesHtml}${z?.calibrationWarning ? `<div class="note">⚠ סך אוכלוסיית אזורי התנועה שונה מאוכלוסיית הרשות לפי הלמ״ס; יש לפרש את השיעורים בזהירות.</div>` : ""}${hasZones ? srcNote(r, `${z.note}`) : ""}`;
  return page("מיפוי גיאוגרפי", `${r.meta.name} · ${yrs(r)}`, body, r, "mappage");
}

function pHotspots(r: R): string {
  const h = r.hotspots;
  if (h.missing) return page("מוקדי תאונות", "", missingBox(h.missing), r);
  const st = h.streets, jn = h.junctions, per = st.rankedBy === "per1000m";
  const sRows = st.top.slice(0, 7).map((x: R) => `<tr><td class="rk">${x.rank}</td><td>${esc(x.name)}</td><td class="num">${x.count}</td>${per ? `<td class="num">${fmt(x.lengthM ? x.lengthM / 1000 : null, 1)}</td><td class="num"><b>${fmt(x.per1000m, 1)}</b></td>` : `<td class="num">${pct(x.pct)}</td>`}
     <td>${x.speed ? x.speed + " קמ״ש" : "—"}</td><td>${x.lanes ?? "—"}</td><td>${x.kind ?? "—"}${x.oneWay ? " · חד־סטרי" : ""}</td></tr>`).join("");
  const body = `
  <div class="card"><h3>רחובות מובילים – תאונות קטלניות וקשות לאורך הרחוב (לא בצמתים)${per ? ", לפי תאונות ל־1,000 מ׳" : ""}</h3>
  <table class="t sm"><thead><tr><th>#</th><th>רחוב</th><th class="num">תאונות</th>${per ? `<th class="num">אורך (ק״מ)</th><th class="num">ל־1,000 מ׳</th>` : `<th class="num">% מהתאונות</th>`}<th>מהירות מותרת</th><th>נתיבים</th><th>סוג רחוב</th></tr></thead><tbody>
  ${sRows}
  <tr class="me"><td></td><td>סה״כ לאורך רחובות (${st.candidates} רחובות)</td><td class="num">${st.total}</td><td colspan="${per ? 5 : 4}"></td></tr></tbody></table>
  ${per ? `<div class="note">דירוג לפי תאונות קטלניות וקשות ל־1,000 מ׳ אורך רחוב, ברחובות עם ${st.minAccidents} תאונות לפחות. אורך הרחוב: ${st.lengthSource?.fromFile ? `חישוב צוות ה־GIS ברלב״ד על בסיס שכבת הרחובות של חברת מפה; רחוב דו־מסלולי נספר פעם אחת${st.lengthSource.fallback ? " (לרחובות שאינם בקובץ: לפי שכבת ה־GIS)" : ""}` : "לפי שכבת הרחובות של חברת מפה (GIS); רחוב דו־מסלולי נספר פעם אחת"}. מאפייני הדרך (מהירות, נתיבים, ראשי/משני) לפי השכבה.</div>`
    : `<div class="note no-print">⚠ לא נטענו אורכי רחובות (טענו מחדש את שכבת הרחובות בלשונית הגדרות), ולכן הדירוג לפי מספר התאונות.</div>`}</div>
  <div class="card"><h3>צמתים מובילים – תאונות קטלניות וקשות</h3>
  <table class="t sm"><thead><tr><th>#</th><th>צומת</th><th>סוג</th><th class="num">קטלניות וקשות</th></tr></thead><tbody>
  ${jn.top.slice(0, 7).map((x: R) => `<tr><td class="rk">${x.rank}</td><td>${esc(x.name)}</td><td>${esc(x.type ?? "—")}</td><td class="num" style="text-align:center">${x.fatalSevere}</td></tr>`).join("")}
  <tr class="me"><td></td><td>סה״כ בצמתים (${jn.count} צמתים)</td><td></td><td class="num" style="text-align:center">${jn.total}</td></tr></tbody></table></div>
  ${(() => {
    const jt = r.accidents?.junctionTypes;
    const jcard = jt ? `<div class="card white"><div class="chead"><h3>תאונות קטלניות וקשות בצמתים, לפי סוג הצומת <span class="hint">${jt.authority.total} תאונות</span></h3></div>${stackRows([
      { label: r.meta.name, segs: [{ v: jt.authority.pct.signal }, { v: jt.authority.pct.roundabout }, { v: jt.authority.pct.other }] },
      { label: natLabel(r), segs: [{ v: jt.national.pct.signal }, { v: jt.national.pct.roundabout }, { v: jt.national.pct.other }], muted: true }],
      ["#105194", "#369fd9", "#9acae8"], ["#105194", "#369fd9", "#9acae8"], ["מרומזר", "מעגל תנועה", "לא מרומזר"])}${[...Object.values(jt.authority.pct), ...Object.values(jt.national.pct)].some((v) => (v as number) > 0 && (v as number) < 4) ? `<div class="note">אחוזים מעוגלים למספרים שלמים (בכל שורה הסכום 100%); מקטע קטן מ־4% מסומן בלי מספר.</div>` : ""}</div>` : "";
    const j0 = jn.top[0], s0 = st.top[0];
    return jcard + insights("pin", [
      s0 ? `הרחוב עם מספר התאונות הקטלניות והקשות הגבוה ביותר: <b>${esc(s0.name)}</b> – ${s0.count} תאונות${per ? ` (${fmt(s0.per1000m, 1)} ל־1,000 מ׳)` : ""}.` : "",
      j0 ? `הצומת המוביל: <b>${esc(j0.name)}</b>${j0.type ? ` (${esc(j0.type)})` : ""} – ${j0.fatalSevere} תאונות קטלניות וקשות.` : "",
      "מוצגים 10 המוקדים המובילים; הרשימה המלאה נמצאת ברלב״ד."]);
  })()}
  ${h.streetNamesLoaded ? "" : `<div class="note no-print">⚠ שמות הרחובות מוצגים כקודים כי לא נטענה רשימת הרחובות.</div>`}
  ${srcNote(r, "שיוך לרחובות וצמתים לפי קודי הרחוב בתיק התאונה. מיקום הצמתים המובילים מסומן במפת הרשות.")}`;
  return page("מוקדי תאונות", `${r.meta.name} · ${yrs(r)}`, body, r);
}

function pRoad(r: R): string {
  const d = r.road;
  if (d.missing) return page("מאפייני הדרך", "", missingBox(d.missing), r);
  const nw = d.network;
  const body = `
  <div class="cols"><div class="card"><h3>מהירות מותרת בדרך (${d.speed.known} תאונות שהמהירות ידועה)</h3>
  ${pairBars([{ label: "עד 50 קמ״ש", a: d.speed.upTo50Pct, b: d.speed.nationalUpTo50Pct }, { label: "60 קמ״ש ומעלה", a: d.speed.over60Pct, b: d.speed.nationalOver60Pct }])}${legendAuth(r.meta.name, natLabel(r))}</div>
  <div class="card"><h3>סוג הדרך (${d.roadType.known} תאונות שהסוג ידוע)</h3>
  ${pairBars([{ label: "חד־סטרית", a: d.roadType.oneWayPct, b: d.roadType.national.oneWayPct }, { label: "דו־סטרית", a: d.roadType.twoWayPct, b: d.roadType.national.twoWayPct }, { label: "מרובת מסלולים עם מפרדה", a: d.roadType.multiPct, b: d.roadType.national.multiPct }], "%", true)}${legendAuth(r.meta.name, natLabel(r))}</div></div>
  ${nw ? `<div class="cols"><div class="card"><h3>רשת הרחובות לפי מהירות מותרת (${fmt(nw.totalKm)} ק״מ)</h3>
    ${hbars([{ label: "עד 30 קמ״ש", v: nw.speedPct.s30 }, { label: "40 קמ״ש", v: nw.speedPct.s40 }, { label: "50 קמ״ש", v: nw.speedPct.s50 }, { label: "60 קמ״ש ומעלה", v: nw.speedPct.s60 }], { unit: "%", decimals: 0 })}
    <div class="note">% מאורך הרחובות שהמהירות בהם ידועה (${pct(nw.knownPct)}). מקור: חברת מפה (שכבת הרחובות).</div></div>
    ${nw.lanesPct ? `<div class="card"><h3>רשת הרחובות לפי מספר נתיבים</h3>${hbars([{ label: "נתיב אחד", v: nw.lanesPct.l1 }, { label: "2 נתיבים", v: nw.lanesPct.l2 }, { label: "3 נתיבים ומעלה", v: nw.lanesPct.l3 }], { unit: "%", decimals: 0 })}
    <div class="note">% מאורך הרחובות שמספר הנתיבים בהם ידוע (לפי סימון הנתיבים בשכבה).</div></div>` : ""}</div>` : ""}
  <div class="card"><h3>שעות החשכה</h3><div class="kpis">${kpi(pct(d.dark.pct), "מהתאונות הקטלניות והקשות בחשכה")}${kpi(pct(d.dark.nationalPct), "ארצי (עירוני)")}${kpi(fmt(d.dark.count), "תאונות בחשכה")}${kpi(fmt(d.dark.lightingWorked), "התאורה פעלה")}${kpi(fmt(d.dark.lightingUnknown), "אין מידע על התאורה")}</div></div>
  <div class="insight">${pct(d.speed.upTo50Pct)} מהתאונות הקטלניות והקשות (שהמהירות המותרת בהן ידועה) אירעו בדרכים עד 50 קמ״ש. ${pct(d.speed.over60Pct)} אירעו בדרכים של 60 קמ״ש ומעלה (${pct(d.speed.nationalOver60Pct)} בדרכים העירוניות בישראל).</div>
  ${srcNote(r, `שדות הדרך בתיק התאונה, דרכים עירוניות, מכלל התאונות הקטלניות והקשות (${d.total}). ההתפלגות מבוססת על התאונות שבהן הנתון ידוע.`)}`;
  return page("מאפייני הדרך", `${r.meta.name} · תאונות קטלניות וקשות`, body, r);
}

function pPedestrians(r: R): string {
  const p = r.pedestrians;
  if (p.missing) return page("הולכי רגל", "", missingBox(p.missing), r);
  const last = p.byYear[p.byYear.length - 1], cl = p.crossingLighting, dn = p.dayNight;
  const body = `
  <div class="kpis">${kpi(fmt(last.killed), `הרוגים ב־${last.year}`, "red")}${kpi(fmt(last.severe), "פצועים קשה", "orange")}${kpi(fmt(p.accidents), "תאונות פגיעה בהולך רגל")}${kpi(pct(p.sharePct), "מהתאונות הקטלניות והקשות")}${kpi(pct(p.nationalSharePct), "ארצי (עירוני)")}</div>
  <div class="cols"><div class="card"><h3>הולכי רגל הרוגים ופצועים קשה</h3>${groupedColumns(p.byYear.map((x: R) => x.year), [
    { name: "הרוגים", color: COLORS.fatal, values: p.byYear.map((x: R) => x.killed) }, { name: "פצועים קשה", color: COLORS.severe, values: p.byYear.map((x: R) => x.severe) }], { height: 190 })}
    <div class="legend"><span><i style="background:${COLORS.fatal}"></i>הרוגים</span><span><i style="background:${COLORS.severe}"></i>פצועים קשה</span></div></div>
  <div class="card"><h3>מיקום ההיפגעות (${p.location.known} תאונות שהמיקום ידוע)</h3>${pairBars(p.location.rows.filter((x: R) => (x.a ?? 0) > 0 || (x.b ?? 0) >= 1), "%", true)}${legendAuth(r.meta.name, natLabel(r))}</div></div>
  <div class="cols"><div class="card"><h3>יום ולילה</h3><div class="kpis">${kpi(fmt(dn.day), "ביום")}${kpi(fmt(dn.night), "בלילה")}${kpi(pct(dn.nightPct), "בלילה")}${kpi(pct(dn.nationalNightPct), "ארצי (עירוני)")}</div></div>
  <div class="card"><h3>תאורה במעברי חצייה – פגיעות בלילה במעבר חצייה (${cl.total})</h3>
    ${cl.total ? hbars([{ label: "התאורה פעלה", v: cl.worked }, { label: "התאורה לא פעלה", v: cl.notWorking }, { label: "אין תאורה במקום", v: cl.noLighting }, { label: "לא ידוע", v: cl.unknown }], { decimals: 0 }) : `<div class="hint">לא היו פגיעות בלילה במעברי חצייה.</div>`}</div></div>
  <div class="insight">בשנים ${yrs(r)} אירעו <b>${p.accidents}</b> תאונות קטלניות וקשות של פגיעה בהולך רגל – <b>${pct(p.sharePct)}</b> מכלל התאונות הקטלניות והקשות ברשות (${pct(p.nationalSharePct)} בדרכים העירוניות בישראל). ${pct(dn.nightPct)} מהן בלילה (${pct(dn.nationalNightPct)} ארצי).</div>
  <div class="insight">${pct(p.crossing.atPct)} מהפגיעות שמקום החצייה בהן ידוע אירעו במעבר חצייה (${pct(p.crossing.nationalAtPct)} ארצי). ${pct(p.junctionPct)} התרחשו בצמתים, ובכ־${pct(p.dartedPct)} מהמקרים הולך הרגל התפרץ אל הכביש או חצה כשהוא מוסתר.</div>
  ${srcNote(r, "פגיעה בהולך רגל לפי סוג התאונה; מיקום ההיפגעות לפי שדה מקום החצייה; התאורה לפי שדה התאורה בתיק.")}`;
  return page("הולכי רגל", `${r.meta.name} · תאונות קטלניות וקשות`, body, r);
}

function pZones(r: R): string {
  const z = r.zones;
  const top = z.rows.filter((x: R) => x.pop >= 300).slice(0, 12);
  const sec = z.bySector.filter((s: R) => s.sector !== "none");
  const body = `
  <div class="card"><h3>מה זה אזור תנועה?</h3><div>משרד התחבורה ונתיבי ישראל חילקו את המדינה ל־1,381 אזורי תנועה לצורכי תכנון. ב${esc(r.meta.name)} ${z.count} אזורים. כל תאונה עם מיקום שויכה לאזור שבו אירעה, והשיעורים מחושבים לפי אוכלוסיית האזור.</div></div>
  ${sec.length > 1 ? `<div class="card"><h3>תאונות קטלניות וקשות ל־1,000 תושבים בשנה, לפי אוכלוסייה עיקרית באזור</h3>
    ${hbars(sec.map((s: R) => ({ label: `${s.label} (${s.zones} אזורים)`, v: s.injPer1000 })), { decimals: 2, avg: z.totalInjury && r.meta.population ? z.totalInjury / r.meta.population / r.meta.years.length * 1000 : null, avgLabel: "כלל הרשות", width: 480 })}</div>` : ""}
  <div class="card"><h3>אזורי התנועה עם מספר התאונות הגבוה ביותר</h3>
  <table class="t sm"><thead><tr><th>אזור</th><th>אוכלוסייה עיקרית</th><th class="num">מספר התושבים באזור</th><th class="num">מספר המועסקים באזור</th><th class="num ctr">תאונות קטלניות וקשות</th><th class="num ctr">תאונות קטלניות וקשות ל־1,000 תושבים בשנה</th></tr></thead><tbody>
  ${top.map((x: R) => `<tr><td>${esc(x.name.replace(/^[^:]*:\s*/, ""))}</td><td>${esc(x.sectorLabel)}</td><td class="num">${fmt(x.pop)}</td><td class="num">${fmt(x.emp)}</td><td class="num">${x.fsAccidents}</td><td class="num">${fmt(x.injPer1000, 2)}</td></tr>`).join("")}
  </tbody></table></div>
  <div class="insight">באזור <b>${esc(top[0]?.name.replace(/^[^:]*:\s*/, "") ?? "—")}</b> אירעו ${top[0]?.fsAccidents ?? 0} תאונות קטלניות וקשות –הגבוה ברשות. אזורים עם שיעור גבוה ומעט תושבים הם לרוב מוקדי תעסוקה ומסחר: מבקרים רבים, תושבים מעטים.</div>
  ${z.calibrationWarning ? `<div class="note">⚠ סך אוכלוסיית אזורי התנועה שונה במידה ניכרת מאוכלוסיית הרשות לפי הלמ״ס (מקדם ${fmt(z.factor, 2)}); יש לפרש את השיעורים בזהירות.</div>` : ""}
  ${srcNote(r, `${z.note} ${z.outside ? `${z.outside} תאונות ברשות מוקמו מחוץ לאזורים המשויכים לה ואינן נכללות בעמוד זה.` : ""}`)}`;
  return page("אזורי תנועה", `${r.meta.name} · היכן יש יותר ופחות תאונות`, body, r);
}

function pRisk(r: R): string {
  const k = r.risk;
  if (k.missing) return page("קבוצות סיכון ומשתמשי דרך", "", missingBox(k.missing), r);
  const rk = k.rankings;
  const card = (title: string, count: string, rate: R, unit: string) =>
    `<div class="card"><h3>${title}</h3><div class="kpi" style="border:0;padding:0"><div class="v">${count}</div></div>
     <div>${fmt(rate.value, 1)} ${unit}</div><div class="hint">${quartileLight(rate.quartile)} מקום ${rate.rank ?? "—"} מתוך ${rate.of ?? "—"} בארץ</div></div>`;
  const sh = k.shares;
  // Ten-year age groups for all injured people when the person-level data is loaded; the monthly casualty file only has three groups.
  const sfa = r.sf?.authority?.agesAll, sfn = r.sf?.national?.agesAll;
  const pc = (c: number, t: number) => (t > 0 ? (c / t) * 100 : null);
  const ageCard = sfa && sfn && sfa.known >= 20
    ? `<div class="card"><h3>גיל הנפגעים – כל הנפגעים בדרכים עירוניות (${sfa.known} שגילם ידוע)</h3>${pairBars(sfa.labels.map((l: string, i: number) => ({ label: l, a: pc(sfa.counts[i], sfa.known), b: pc(sfn.counts[i], sfn.known) })), "%", false, 560, 36)}${legendAuth(r.meta.name, "ארצי")}
      <div class="note">תושבי הרשות בני 65+: ${pct(sh.residents[2])} מהאוכלוסייה (${pct(sh.nationalResidents[2])} ארצי).</div></div>`
    : `<div class="card"><h3>גיל הנפגעים</h3>${pairBars(sh.injured ? [
      { label: "נפגעים 0–14", a: sh.injured[0], b: sh.national?.[0] ?? null }, { label: "נפגעים 15–64", a: sh.injured[1], b: sh.national?.[1] ?? null }, { label: "נפגעים 65+", a: sh.injured[2], b: sh.national?.[2] ?? null },
      { label: "תושבים בני 65+", a: sh.residents[2], b: sh.nationalResidents[2] }] : [], "%", false, 560)}${legendAuth(r.meta.name, "ארצי")}
      <div class="note">חלוקה מפורטת לפי גיל מוצגת כשנטענים נתוני המעורבים.</div></div>`;
  const body = `
  <div class="sub" style="margin-top:-6px">כל הנפגעים בשטח הרשות (כולל פצועים קל וכבישים בין־עירוניים) · ${rng("01/2021", esc(k.updated))}</div>
  <div class="cols3">
   ${card("נפגעים בני 65+", fmt(k.over65), rk.age65, "ל־10,000 בני 65+ בשנה")}
   ${card("נפגעים בני 0–14", fmt(k.under20), rk.age0_14, "ל־10,000 בני 0–14 בשנה")}
   ${card("נפגעים רוכבי כלים זעירים חשמליים", fmt(k.electric), rk.ebikes, "ל־10,000 תושבים בשנה")}
   ${card("נפגעים רוכבי אופנוע", fmt(k.motorcycles), rk.motorcycles, "ל־10,000 תושבים בשנה")}
   <div class="card"><h3>הולכי רגל נפגעים</h3><div class="kpi" style="border:0;padding:0"><div class="v">${fmt(k.pedestrians)}</div></div><div>${pct(k.pedestrianShare)} מכלל הנפגעים</div></div>
   <div class="card"><h3>משאיות מעל 3.5 טון מעורבות</h3><div class="kpi" style="border:0;padding:0"><div class="v">${fmt(k.trucks)}</div></div><div>${pct(k.vehicleShare.truck, 1)} מכלי הרכב המעורבים (${pct(k.vehicleShare.nationalTruck, 1)} ארצי)</div></div></div>
  ${ageCard}

  <div class="insight">בשטח הרשות נפגעו <b>${fmt(k.over65)}</b> בני 65+ – ${pct(sh.injured?.[2])} מהנפגעים שגילם ידוע, לעומת ${pct(sh.residents[2])} מהתושבים (${pct(sh.national?.[2])} ארצי). ${pct(k.electricShare, 1)} מהנפגעים רכבו על אופניים או קורקינטים חשמליים (${pct(k.nationalElectricShare, 1)} ארצי); ${pct(k.vehicleShare.motorcycle, 1)} מכלי הרכב המעורבים הם אופנועים (${pct(k.vehicleShare.nationalMotorcycle, 1)} ארצי).</div>
  ${srcNote(r, `עדכון ${esc(k.updated)}. כל הנפגעים בתחום השיפוט לפי מקום התאונה, ולכן אינם זהים לעמודים האחרים. שיעורי הגיל לפי אוכלוסיית קבוצת הגיל ברשות. מקום 1 = השיעור הנמוך ביותר.`)}`;
  return page("קבוצות סיכון ומשתמשי דרך", `${r.meta.name}`, body, r);
}

/** Age groups of the injured-per-10,000 ranking (built on the server from whole bands of the authorities file). */
/** Short descriptive name per age group (same order as FINE_AGE_GROUPS). */
const AGE_NAMES = ["פעוטות וגיל רך", "ילדי גן וראשית יסודי", "ילדים בוגרים", "נוער ותיכון", "צעירים ונהגים חדשים", "בוגרים צעירים", "גילאי משפחה ויוממות", "בוגרים ותיקים בנהיגה", "טרום פרישה", "זקנים צעירים", "זקנים", "זקנים מבוגרים מאוד"];
const FINE_AGE_GROUPS: [string, string][] = [["a0_4", "0–4"], ["a5_9", "5–9"], ["a10_14", "10–14"], ["a15_17", "15–17"], ["a18_24", "18–24"], ["a25_34", "25–34"], ["a35_44", "35–44"], ["a45_54", "45–54"], ["a55_64", "55–64"], ["a65_74", "65–74"], ["a75_84", "75–84"], ["a85p", "85+"]];

function pPeers(r: R): string {
  const p = r.peers, h = r.risk;
  if (p.missing) return page("השוואה בין רשויות", "", missingBox(p.missing), r);
  const ageGroups: [string, R][] = !h || h.missing ? [] : h.rankings.a0_4 ? FINE_AGE_GROUPS.map(([key, l]) => [`בני ${rng2(l)}`, h.rankings[key]] as [string, R])
    : [["בני 0–14", h.rankings.age0_14], ["בני 15–64", h.rankings.age15_64], ["בני 65+", h.rankings.age65]];
  const ageRows = !h || h.missing ? "" : ageGroups.map(([l, x]: R) =>
    `<tr><td>נפגעים ${l}${h.rankings.a0_4 ? "" : `<div class="hint">ל־10,000 תושבים ${l} בשנה</div>`}</td><td class="num ${x.value !== null && x.groupAvg !== null && x.value > x.groupAvg ? "above" : ""}">${fmt(x.value, 1)}</td><td class="num">${fmt(x.groupAvg, 1)}</td>
     <td>${gauge(x.value, x.groupAvg, Math.max(x.value ?? 0, x.groupAvg ?? 0) * 1.6)}</td><td class="num ctr">${x.groupRank ?? "—"}/${x.groupOf ?? "—"}</td></tr>`).join("");
  // large groups: keep the 3 highest, the 3 lowest and the authority's neighbourhood (max ~20 bars)
  const sortedM = [...p.members].sort((x: R, y: R) => y.rate - x.rate);
  const me = sortedM.findIndex((x: R) => x.code === r.meta.code);
  const shownMembers = sortedM.length <= 12 ? sortedM : sortedM.filter((_: R, i: number) => i < 3 || i >= sortedM.length - 3 || Math.abs(i - me) <= 2);
  const body = `
  <div class="card"><h3>מול מי משווים, ולמה?</h3><div>${esc(r.meta.name)} נמצאת בקבוצה: <b>${esc(p.groupLabel)}</b> – ${p.size} רשויות. ${r.regional ? "ההשוואה היא לשאר המועצות האזוריות, כולל הדרכים הבין־עירוניות בשטחן." : "ההשוואה היא לרשויות מאותו מגזר ובגודל דומה, ולא לכלל הארץ."}</div></div>
  <div class="card"><h3>הרוגים ופצועים קשה ל־10,000 תושבים בשנה (ממוצע ${yrs(r)})</h3>
  ${hbars(shownMembers.map((x: R) => ({ label: x.name, v: x.rate, highlight: x.code === r.meta.code })), { decimals: 2, avg: p.groupAvg, avgLabel: "ממוצע הקבוצה", width: 620, rowH: 22 })}
  ${shownMembers.length < p.members.length ? `<div class="note">מוצגות ${shownMembers.length} מתוך ${p.members.length} הרשויות בקבוצה: 3 הגבוהות, 3 הנמוכות והרשויות הקרובות ל${esc(r.meta.name)}.</div>` : ""}
  <div class="legend"><span><i style="background:${COLORS.accent}"></i>${esc(r.meta.name)}</span><span><i style="background:${COLORS.above}"></i>מעל ממוצע הקבוצה</span><span><i style="background:${COLORS.primary}"></i>מתחת לממוצע</span><span><i style="background:${COLORS.avg}"></i>קו הממוצע</span></div></div>
  ${ageRows ? `<div class="card"><h3>${h.rankings.a0_4 ? `נפגעים לפי גיל – ל־10,000 בקבוצת הגיל בשנה, ${yrs(r)}` : `נפגעים לפי גיל – מול ממוצע הקבוצה (${rng("01/2021", esc(h.updated))})`}</h3><table class="t sm"><thead><tr><th>מדד</th><th class="num">${esc(r.meta.name)}</th><th class="num">ממוצע הקבוצה</th><th>מול הממוצע</th><th class="num ctr">מקום בקבוצה</th></tr></thead><tbody>${ageRows}</tbody></table></div>` : ""}
  <div class="insight">${esc(r.meta.name)} במקום <b>${p.rank}</b> מתוך <b>${p.rankOf}</b> בקבוצת ההשוואה (מקום 1 = השיעור הנמוך ביותר). השיעור (${fmt(p.value, 2)}) ${p.pctVsGroup !== null ? (p.pctVsGroup >= 0 ? "גבוה" : "נמוך") + ` בכ־${fmt(Math.abs(p.pctVsGroup))}% מממוצע הקבוצה (${fmt(p.groupAvg, 2)}).` : ""}</div>
  ${srcNote(r, `${esc(p.note)} דרכים עירוניות; הנפגעים אינם בהכרח תושבי הרשות. ברשויות קטנות השיעור תנודתי.${commNote(r)}`)}`;
  return page("השוואה בין רשויות", p.groupLabel + star(r), body, r);
}

function pRanking(r: R): string {
  const k = r.ranking, h = r.risk;
  if (k.missing) return page("דירוג ארצי", "", missingBox(k.missing), r);
  const row = (label: string, unit: string, x: R) => {
    const above = x.value !== null && x.groupAvg !== null && x.value > x.groupAvg;
    return `<tr><td>${label}<div class="hint">${unit}</div></td><td class="num ${above ? "above" : ""}">${fmt(x.value, 2)}</td><td class="num">${fmt(x.groupAvg, 2)}</td>
    <td>${gauge(x.value, x.groupAvg, Math.max(x.value ?? 0, x.groupAvg ?? 0) * 1.6)}</td><td class="num ctr">${x.groupRank ?? "—"}/${x.groupOf ?? "—"}</td><td class="num ctr">${x.nationalRank ?? x.rank ?? "—"}/${x.nationalOf ?? x.of ?? "—"}</td><td>${quartileLight(x.quartile)}</td></tr>`;
  };
  const sev = k.severity.map((x: R) => row(x.label, x.unit, x)).join("");
  const fineAge = !h.missing && !!h.rankings.a0_4;
  const ageDefs = h.missing ? [] : fineAge ? FINE_AGE_GROUPS.filter(([key]) => h.rankings[key]?.value != null).map(([key, l]) => [`בני ${rng2(l)}`, "", h.rankings[key]])
    : [["נפגעים בני 65+", "ל־10,000 בני 65+ בשנה", h.rankings.age65], ["נפגעים בני 0–14", "ל־10,000 בני 0–14 בשנה", h.rankings.age0_14], ["נפגעים בני 15–64", "ל־10,000 בני 15–64 בשנה", h.rankings.age15_64]];
  const risk = h.missing ? "" : [...ageDefs,
    ["נפגעים רוכבי כלים זעירים חשמליים", "ל־10,000 תושבים בשנה", h.rankings.ebikes], ["נפגעים רוכבי אופנוע", "ל־10,000 תושבים בשנה", h.rankings.motorcycles]].map(([l, u, x]) => row(l as string, u as string, x)).join("");
  const head = `<thead><tr><th>מדד</th><th class="num">${esc(r.meta.name)}</th><th class="num">ממוצע הקבוצה</th><th>מול הממוצע</th><th class="num ctr">מקום בקבוצה</th><th class="num ctr">מקום בארץ</th><th>רבעון ארצי</th></tr></thead>`;
  const body = `
  <div class="card"><h3>מדדי חומרה · ${yrs(r)} · דרכים עירוניות · ל־10,000 תושבים בשנה</h3><table class="t sm tight">${head}<tbody>${sev}</tbody></table></div>
  ${risk ? `<div class="card"><h3>קבוצות סיכון · ${rng("01/2021", esc(h.updated))} · כל הנפגעים בשטח השיפוט</h3><table class="t sm tight">${head}<tbody>${risk}</tbody></table>${fineAge ? `<div class="note">איך מחושב שיעור הגיל: מספר הנפגעים בקבוצת הגיל בשנה (כל הנפגעים בדרכים עירוניות ${yrs(r)}) לכל 10,000 תושבים באותה קבוצת גיל. קבוצות הגיל: ${FINE_AGE_GROUPS.map(([, l], i) => `${rng2(l)} ${AGE_NAMES[i]}`).join(" · ")}. בקובצי התאונות יש קבוצה אחת של בני 15–19, ולכן הנפגעים בה מחולקים בין 15–17 ל־18–24 ביחס של 3 ל־2.</div>` : ""}</div>` : ""}
  <div class="legend"><span>${quartileLight("green")} העיגול הגדול מסמן את מיקום הרשות ביחס לכלל הרשויות בארץ: ירוק = הרבע עם השיעור הנמוך ביותר (טוב), אדום = הרבע עם השיעור הגבוה ביותר</span></div>
  <div class="legend"><span><i style="background:${COLORS.avg}"></i>קו: ממוצע הקבוצה</span><span><i style="background:${COLORS.above}"></i>מעל הממוצע</span><span><i style="background:${COLORS.primary}"></i>מתחת לממוצע</span></div>
  <div class="note">איך קוראים את הטבלאות: ״ממוצע הקבוצה״ הוא ממוצע השיעורים של הרשויות בקבוצת ההשוואה (אותו מגזר וגודל דומה). ״מקום בקבוצה״ הוא מקום הרשות בקבוצת ההשוואה, ו״מקום בארץ״ הוא מקומה בין כל הרשויות בדירוג הארצי; מקום 1 = השיעור הנמוך ביותר.</div>
  ${notesBox(r)}
  ${srcNote(r, `${esc(k.note)}${k.nationalSetSize > 230 ? "" : ` הדירוג ב־${k.nationalSetSize} עיריות ומועצות מקומיות; מועצות אזוריות אינן מדורגות כי תאונות משויכות לפי היישוב.`}${commNote(r)}`)}`;
  return page("דירוג ארצי", `${r.meta.name} מול ${k.nationalSetSize > 230 ? "הרשויות המקומיות" : "עיריות ומועצות מקומיות"}${star(r)}`, body, r);
}


function pPersons(r: R): string {
  const pr = r.persons, res = pr.residents, yd = pr.youngDrivers;
  const resCard = res ? `<div class="card"><h3>תושבי ${esc(r.meta.name)} ותושבי חוץ – נפגעים בשטח הרשות</h3>
    ${groupedColumns(["הרוגים", "פצועים קשה", "פצועים קל"], [
      { name: "תושבי הרשות", color: COLORS.primary, values: [res.killed.resident, res.severe.resident, res.light.resident] },
      { name: "תושבי חוץ", color: COLORS.nat, values: [res.killed.outside, res.severe.outside, res.light.outside] }], { width: 480, height: 130 })}
    <div class="legend"><span><i style="background:${COLORS.primary}"></i>תושבי הרשות</span><span><i style="background:${COLORS.nat}"></i>תושבי חוץ</span></div>
    ${(() => { const t = res.killed.resident + res.severe.resident, o = res.killed.outside + res.severe.outside; return t + o ? `<div class="insight"><b>${pct((t / (t + o)) * 100)}</b> מההרוגים והפצועים קשה בשטח הרשות הם תושבי הרשות, ו־${pct((o / (t + o)) * 100)} תושבי חוץ.</div>` : ""; })()}</div>` : "";
  const ydCard = yd ? `<div class="cols"><div class="card"><h3>מעורבות נהג צעיר (עד גיל 24) – תאונות קטלניות וקשות</h3><div class="kpis">${kpi(`${fmt(yd.young)}<div style="font-size:.5em;font-weight:400">(${pct(yd.pct)})</div>`, "מספר התאונות הקטלניות והקשות שבהן היה מעורב נהג צעיר")}${yd.newDrivers ? kpi(fmt(yd.newDrivers), "נהגים חדשים (פחות משנתיים)") : ""}</div></div>
    <div class="card"><h3>לפי שנה</h3>${columnChart(yd.byYear.map((x: R) => String(x.year)), yd.byYear.map((x: R) => x.young), undefined, { height: 170 })}</div></div>` : "";
  const agesCard = pr.ages ? `<div class="card"><h3>הרוגים ופצועים קשה לפי גיל (${yrs(r)})</h3>${columnChart(pr.ages.severe.map((x: R) => x.label), pr.ages.severe.map((x: R) => x.pct), pr.ages.national.map((x: R) => x.pct), { unit: "%", width: 480, height: 150 })}
    <div class="legend"><span><i style="background:${COLORS.primary}"></i>${esc(r.meta.name)}</span><span><i class="ln"></i>${esc(natLabel(r))} (קו)</span></div></div>` : "";
  const body = `${resCard}${agesCard}${ydCard}
  ${!res ? `<div class="note no-print">פילוח תושבים / תושבי חוץ יוצג כשנטען קובץ הנפגעים.</div>` : ""}${!yd ? `<div class="note no-print">ניתוח נהגים צעירים יוצג כשנטען קובץ המעורבים.</div>` : ""}
  ${srcNote(r, "תושב – יישוב המגורים של הנפגע בתחום הרשות. נהג צעיר – נהג עד גיל 24.")}`;
  return page("תושבים, תושבי חוץ ונהגים צעירים", scopeSub(r), body, r);
}

// ---------------------------------------------------------------------------------------------------------------
// Pages built from the Superfile (person level): road users, pedestrians in depth, drivers / time / junctions.
// ---------------------------------------------------------------------------------------------------------------
const sh = (c: number, t: number): number | null => (t > 0 ? (c / t) * 100 : null);
const sfNote = (r: R, extra = "") => `<div class="note">${SRC_CREDIT}. הנתונים: כל המעורבים בתאונות בדרכים עירוניות, ${yrs(r)}; הרוגים ופצועים קשה לפי חומרת הפגיעה של המעורב.${extra ? " " + extra : ""}</div>`;

/** Rows for pairBars from two count arrays (authority vs national), shares of each total. */
function shareRows(labels: string[], a: number[], n: number[], ta?: number, tn?: number): { label: string; a: number | null; b: number | null }[] {
  const A = ta ?? a.reduce((x, y) => x + y, 0), N = tn ?? n.reduce((x, y) => x + y, 0);
  return labels.map((label, i) => ({ label, a: sh(a[i] ?? 0, A), b: sh(n[i] ?? 0, N) }));
}

const SHORT_USER: Record<string, string> = { ped: "הולכי רגל", car: "רכב פרטי", moto: "אופנוע", micro: "חשמליים", bike: "אופניים", heavy: "משאית", bus: "אוטובוס", other: "אחר" };

function pUsers(r: R): string {
  const sf = r.sf, a = sf.authority, n = sf.national;
  const vul = (x: R) => ["ped", "moto", "micro", "bike"].reduce((t, k) => t + x.users.find((u: R) => u.key === k).total, 0);
  const rows = a.users.map((u: R, i: number) => ({ label: u.label, a: sh(u.total, a.ksi), b: sh(n.users[i].total, n.ksi), cnt: u.total })).filter((x: R) => x.cnt > 0 || (x.b ?? 0) >= 2);
  const main = a.users.filter((u: R) => u.total > 0).slice(0, 6);
  const trend = `<table class="t"><thead><tr><th>משתמש דרך</th>${sf.years.map((y: number) => `<th class="num">${y}</th>`).join("")}<th class="num">סה״כ</th></tr></thead><tbody>
    ${main.map((u: R) => `<tr><td>${esc(SHORT_USER[u.key] ?? u.label)}</td>${u.byYear.map((v: number) => `<td class="num">${v || "·"}</td>`).join("")}<td class="num"><b>${u.total}</b></td></tr>`).join("")}
    <tr class="me"><td>סה״כ</td>${sf.years.map((_: number, i: number) => `<td class="num">${a.users.reduce((t: number, u: R) => t + u.byYear[i], 0)}</td>`).join("")}<td class="num">${a.ksi}</td></tr></tbody></table>`;
  const ageRows = a.ages.labels.map((l: string, i: number) => ({ l, a: sh(a.ages.counts[i], a.ages.known), b: sh(n.ages.counts[i], n.ages.known) }));
  const g = a.gender, gn = n.gender, S = a.sector, SN = n.sector, rel = r.profile.religion;
  const sectorKnown = S.jews + S.arabs + S.others;
  const resPop = rel?.jewsOthers ?? null;
  const SNk = SN.jews + SN.arabs + SN.others;
  const genderSectorRows = [
    ...(sectorKnown >= 10 ? [{ label: "יהודים ואחרים", a: sh(S.jews + S.others, sectorKnown), b: sh(SN.jews + SN.others, SNk) }, { label: "ערבים", a: sh(S.arabs, sectorKnown), b: sh(SN.arabs, SNk) }] : []),
  ];
  const sectorNote = sectorKnown >= 10 && resPop !== null && resPop < 99 ? `<div class="note">ערבים הם ${pct(100 - resPop, 1)} מתושבי הרשות ו־${pct(sh(S.arabs, sectorKnown), 1)} מהנפגעים חמור.</div>` : "";
  const sForeign = S.foreigners ?? 0, sUnknown = S.unknown ?? 0;
  const sectorExcl = sForeign > 0 || sUnknown > 0 ? `<div class="note">בגרף אינם נכללים זרים (${fmt(sForeign)}) ומי שהחברה שלו אינה ידועה (${fmt(sUnknown)}).</div>` : "";
  // two separate widgets (#118): society as grouped bars, gender as a small infographic (man and woman figures filled in proportion)
  const societyCard = genderSectorRows.length ? `<div class="card"><h3>חברה <span class="hint">נפגעים חמור: הרוגים ופצועים קשה, מתוך ${fmt(sectorKnown)} נפגעים חמור שהחברה שלהם ידועה</span></h3>${pairBars(genderSectorRows, "%", false, 360, 33)}${legendAuth(r.meta.name, natLabel(r))}${sectorNote}${sectorExcl}</div>` : "";
  const genderCard = g.male + g.female > 0 ? `<div class="card"><h3>מגדר <span class="hint">נפגעים חמור: הרוגים ופצועים קשה</span></h3>${genderInfographic([
    { label: r.meta.name, male: sh(g.male, g.male + g.female), color: COLORS.primary },
    ...(gn.male + gn.female > 0 ? [{ label: natLabel(r), male: sh(gn.male, gn.male + gn.female), color: COLORS.nat }] : []),
  ], { male: "גברים", female: "נשים" })}</div>` : "";
  const sectorCard = `<div>${societyCard}${genderCard}</div>`;
  const rs = a.residents, away = a.residentsAway;
  const resKnown = rs ? rs.resident + rs.outside : 0;
  const resCard = rs && resKnown ? `<div class="card"><h3>תושבים ותושבי חוץ <span class="hint">נפגעים חמור בדרכים עירוניות בלבד</span></h3>
      <div><b>${pct(sh(rs.resident, resKnown))}</b> מהנפגעים חמור (הרוגים ופצועים קשה) בדרכים העירוניות בשטח הרשות הם תושבי הרשות (${fmt(rs.resident)}) ו־<b>${pct(sh(rs.outside, resKnown))}</b> תושבי חוץ (${fmt(rs.outside)}). החישוב ללא נפגעים שיישוב מגוריהם לא ידוע, ובדרכים עירוניות בלבד (ללא דרכים בין־עירוניות).
      <b>${fmt(away.total)}</b> מתושבי הרשות נהרגו או נפצעו קשה מחוץ לרשות${away.top.length ? `, בעיקר ב${away.top.slice(0, 2).map((t: R) => `${OWN}${esc(t.name)}${OWN} (${t.n})`).join(" וב")}` : ""}.</div></div>` : "";
  const top = rows.slice().sort((x: R, y: R) => (y.a ?? 0) - (x.a ?? 0))[0];
  const vA = sh(vul(a), a.ksi), vN = sh(vul(n), n.ksi);
  const body = `
  <div class="kpis">${kpi(fmt(a.ksi), `נפגעים חמור: הרוגים ופצועים קשה (${yrs(r)})`)}${kpi(fmt(a.killed), "מהם הרוגים", "red")}${kpi(pct(vA), "משתמשי דרך פגיעים (הולכי רגל, אופנוע וקטנוע, אופניים, אופניים חשמליים וקורקינט חשמלי)")}${kpi(pct(vN), `משתמשי דרך פגיעים – ממוצע ארצי (${natLabel(r)})`)}</div>
  <div class="cols"><div class="card"><h3>נפגעים חמור לפי סוג משתמש דרך</h3>${pairBars(rows, "%", true, 360, 31)}${legendAuth(r.meta.name, natLabel(r))}</div>
  <div class="card"><h3>נפגעים חמור לפי סוג משתמש דרך ושנה (מספרים)</h3>${trend}</div></div>
  <div class="cols"><div class="card"><h3>קבוצת גיל <span class="hint">${a.ages.known} מתוך ${a.ksi} נפגעים חמור (הרוגים ופצועים קשה) שגילם ידוע</span></h3>${pairBars(ageRows.map((x: R) => ({ label: x.l, a: x.a, b: x.b })), "%", false, 360, 40)}${legendAuth(r.meta.name, natLabel(r))}</div>
  ${sectorCard}</div>
  ${resCard || `<div class="note">אין נתוני יישוב מגורים.</div>`}
  <div class="insight">${top ? `קבוצת המשתמשים הגדולה בין ההרוגים והפצועים קשה: <b>${esc(top.label)}</b> (${pct(top.a)}; ${pct(top.b)} ארצי). ` : ""}משתמשי הדרך הפגיעים (הולכי רגל, רוכבי אופנוע, אופניים וקורקינט) הם <b>${pct(vA)}</b> מההרוגים והפצועים קשה${vN !== null ? ` לעומת ${pct(vN)} ארצית` : ""}.</div>
  ${sfNote(r)}`;
  return page("משתמשי דרך נפגעים", `${r.meta.name} · נפגעים חמור לפי סוג משתמש דרך, קבוצת גיל, מגדר וחברה`, body, r);
}

function pPedDeep(r: R): string {
  const sf = r.sf, a = sf.authority, n = sf.national, p = a.ped, pn = n.ped;
  if (!p.total) return page("הולכי רגל – מי נפגע, היכן ובמעורבות מי", r.meta.name, `<div class="note">לא נמצאו הולכי רגל שנהרגו או נפצעו קשה בשטח הרשות בתקופה.</div>${sfNote(r)}`, r);
  const ped = a.users.find((u: R) => u.key === "ped"), pedN = n.users.find((u: R) => u.key === "ped");
  // 65+ = the groups 65-74, 75-84, 85+; children = 0-4, 5-9, 10-14
  const sumFrom = (c: number[], from: number, to = c.length) => c.slice(from, to).reduce((x, y) => x + y, 0);
  const old = sumFrom(p.ages.counts, 9), oldN = sumFrom(pn.ages.counts, 9);
  const child = sumFrom(p.ages.counts, 0, 3), childN = sumFrom(pn.ages.counts, 0, 3);
  const placeRows = shareRows(p.place.labels, p.place.counts, pn.place.counts);
  const wayRows = shareRows(p.way.labels, p.way.counts, pn.way.counts).filter((x) => x.label !== "אחר"); // "אחר" cannot be explained from the field values (#124)
  const ageRows = shareRows(p.ages.labels, p.ages.counts, pn.ages.counts, p.ages.known, pn.ages.known);
  const atCross = p.place.counts[0] + p.place.counts[1], atCrossN = pn.place.counts[0] + pn.place.counts[1];
  const V = sf.victims, H = sf.hitters, M: number[][] = a.matrix, MN: number[][] = n.matrix;
  const max = Math.max(1, ...M.flat());
  const rowTot = M.map((row) => row.reduce((x, y) => x + y, 0));
  const matrix = `<table class="t heat"><thead><tr><th>הנפגע ↓ · הצד השני ←</th>${H.map((h: R) => `<th class="num">${esc(h.label)}</th>`).join("")}<th class="num">סה״כ</th></tr></thead><tbody>
    ${V.map((v: R, i: number) => rowTot[i] && v.key === "ped" ? `<tr><td>${esc(v.label)}</td>${M[i]!.map((c) => `<td class="num" style="background:rgba(16,81,148,${(c / max) * 0.55})">${c || "·"}</td>`).join("")}<td class="num"><b>${rowTot[i]}</b></td></tr>` : "").join("")}
    </tbody></table>`;
  const heavyShare = sh(M[0]![0]! + M[0]![1]!, rowTot[0]!), heavyShareN = sh(MN[0]![0]! + MN[0]![1]!, MN[0]!.reduce((x, y) => x + y, 0));
  const body = `
  <div class="kpis five">${kpi(fmt(p.total), "הולכי רגל שנהרגו או נפצעו קשה")}${kpi(fmt(p.killed), "מהם הרוגים", "red")}${kpi(fmt(old), "מהם בני 65+")}${kpi(fmt(child), "מהם ילדים עד גיל 14")}${kpi(pct(sh(ped.total, a.ksi)), `מכלל הנפגעים הקשים (${pct(sh(pedN.total, n.ksi))} ארצי)`)}</div>
  <div class="cols"><div class="card"><h3>גיל הולכי הרגל (${p.ages.known} שגילם ידוע${p.total > p.ages.known ? ` · ${p.total - p.ages.known} לא ידוע` : ""})</h3>${pairBars(ageRows, "%", false, 360, 38)}${legendAuth(r.meta.name, natLabel(r))}</div>
  <div class="card"><h3>מקום החצייה (${p.place.known} שהמקום ידוע · ${p.total - p.place.known} לא ידוע)</h3>${pairBars(placeRows, "%", false, 360, 38)}${legendAuth(r.meta.name, natLabel(r))}</div></div>
  <div class="cols"><div class="card"><h3>אופן החצייה (${p.way.known} שהאופן ידוע · ${p.total - p.way.known} לא ידוע)</h3>${pairBars(wayRows, "%", false, 360, 38)}<div class="note">הקטגוריה ״אחר״ אינה מוצגת. האחוזים הם מכלל הולכי הרגל שאופן החצייה שלהם ידוע.</div></div>
  <div class="card"><h3>עיקרי הממצאים</h3><div>${p.place.known ? `<b>${pct(sh(atCross, p.place.known))}</b> מהולכי הרגל נפגעו במעבר חצייה (${pct(sh(atCrossN, pn.place.known))} ארצי)${atCross ? `, מהם ${p.place.counts[1]} במעבר ללא רמזור` : ""}. ` : ""}<b>${pct(sh(old, p.ages.known))}</b> הם בני 65+ (${pct(sh(oldN, pn.ages.known))} ארצי) ו־<b>${pct(sh(child, p.ages.known))}</b> ילדים עד גיל 14 (${pct(sh(childN, pn.ages.known))} ארצי).${heavyShare !== null ? ` ${pct(heavyShare)} מהפגיעות בהולכי רגל היו בידי משאית, רכב מסחרי או אוטובוס (${pct(heavyShareN)} ארצי).` : ""}</div></div></div>
  <div class="card"><h3>הולכי רגל הרוגים ופצועים קשה, לפי הצד השני בתאונה</h3>${matrix}
    <div class="note">הצד השני = הנהג או הרוכב האחר המעורב בתאונה; כשיש כמה צדדים נבחר הכבד ביותר. ״ללא צד שני״ – תאונה עצמית או נפגע בכלי הרכב היחיד.</div></div>
  ${sfNote(r, "מקום ואופן החצייה לפי השדות בתיק התאונה; כשהנתון חסר – התיק לא נכלל באחוזים.")}`;
  return page("הולכי רגל – מי נפגע, היכן ובמעורבות מי", `${r.meta.name} · הרוגים ופצועים קשה · ${yrs(r)}`, body, r);
}

function pDrivers(r: R): string {
  const sf = r.sf, a = sf.authority, n = sf.national, d = a.drivers, dn = n.drivers, t = a.time, tn = n.time, j = a.junction, jn = n.junction;
  const hours = t.hours.map((v: number) => sh(v, d.accidents)), hoursN = tn.hours.map((v: number) => sh(v, dn.accidents));
  const hourLabels = t.hours.map((_: number, i: number) => (i % 3 === 0 ? String(i) : ""));
  const wdRows = t.weekdayLabels.map((l: string, i: number) => ({ label: l, a: sh(t.weekdays[i], d.accidents), b: sh(tn.weekdays[i], dn.accidents) }));
  // "אחר" is dropped (cannot be explained from the field values); "ללא בקרה" is explained in the card note (#124).
  const ctrlRows = shareRows(j.control.labels, j.control.counts, jn.control.counts).filter((x) => x.label !== "אחר" && ((x.a ?? 0) > 0 || (x.b ?? 0) >= 2));
  const night = sh(t.night, d.accidents), nightN = sh(tn.night, dn.accidents);
  const body = `
  <div class="kpis">${kpi(fmt(d.accidents), "תאונות קטלניות וקשות")}${kpi(`${fmt(d.young)}<div style="font-size:.5em;font-weight:400">(${pct(d.youngPct)})</div>`, "מעורבות נהג צעיר (עד גיל 24): מספר התאונות הקטלניות והקשות שבהן היה מעורב נהג צעיר")}${kpi(fmt(d.newDrivers), "תאונות עם נהג חדש (פחות משנתיים)")}</div>
  <div class="cols"><div class="card"><h3>תאונות קטלניות וקשות עם נהג צעיר (עד גיל 24), לפי שנה</h3>${columnChart(sf.years.map(String), d.youngByYear, undefined, { height: 120 })}
    <div class="note">בתאונות אלה היו מעורבים ${fmt(d.youngDrivers)} נהגים צעירים (תאונה אחת יכולה לכלול יותר מנהג צעיר אחד).</div></div>
  <div class="card"><h3>ימות השבוע – % מהתאונות הקטלניות והקשות</h3>${columnChart(t.weekdayLabels, wdRows.map((x: R) => x.a), wdRows.map((x: R) => x.b), { unit: "%", height: 120 })}${legendAuth(r.meta.name, natLabel(r), true)}</div></div>
  <div class="card"><h3>שעת התאונה – אחוז מהתאונות הקטלניות והקשות בכל שעה</h3>${columnChart(hourLabels, hours, hoursN, { unit: "%", width: 760, height: 105 })}
    <div class="legend"><span><i style="background:${COLORS.primary}"></i>${esc(r.meta.name)}</span><span><i class="ln"></i>${esc(natLabel(r))} (קו)</span></div></div>
  <div class="cols"><div class="card"><h3>בקרה בצומת – ${j.atJunction} תאונות בצמתים (${j.control.known} שהבקרה ידועה)</h3>${ctrlRows.length ? pairBars(ctrlRows, "%", true, 360, 38) : `<div class="note">אין נתוני בקרה.</div>`}${legendAuth(r.meta.name, natLabel(r))}<div class="note">ללא בקרה – צומת שאין בו רמזור ואין בו תמרור עצור או זכות קדימה. הקטגוריה ״אחר״ אינה מוצגת, והאחוזים הם מכלל התאונות בצמתים שהבקרה בהן ידועה.</div></div>
  <div class="card"><h3>סוג התשתית במקום התאונה</h3>${a.infra.length ? hbars(a.infra.map((x: R) => ({ label: x.label, v: x.n })), { decimals: 0, width: 360 }) : `<div class="note">אין נתוני תשתית.</div>`}
    <div class="note">מוצגים סוגי תשתית מוגדרים בלבד (ללא ״אחר״ ו״לא ידוע״).</div></div></div>
  <div class="insight">${pct(d.youngPct)} מהתאונות הקטלניות והקשות כללו נהג צעיר, עד גיל 24 (${pct(dn.youngPct)} ארצי). ${pct(night)} אירעו בלילה (${pct(nightN)} ארצי), ו־${pct(sh(j.atJunction, j.accidents))} בצמתים (${pct(sh(jn.atJunction, jn.accidents))} ארצי).</div>
  ${sfNote(r, "נהג צעיר – נהג עד גיל 24; נהג חדש – נהג שסומן בנתוני הרלב״ד כנהג חדש. מי שלא היה הנהג בתאונה אינו נספר.")}`;
  return page("נהגים, שעות ומאפייני התאונה", `${r.meta.name} · תאונות קטלניות וקשות · ${yrs(r)}`, body, r);
}

function pMatrix(r: R): string {
  const m = r.matrix;
  if (!m) return page("מטריצת יישובים", "", missingBox(["localities"]), r);
  const maxFs = Math.max(1, ...m.rows.map((x: R) => x.fsAccidents)), maxRate = Math.max(1e-9, ...m.rows.map((x: R) => x.injPer1000 ?? 0));
  const heat = (v: number, max: number) => `background:rgba(216,67,21,${Math.min(0.85, (v / max) * 0.85).toFixed(2)})`;
  const rows = m.rows.slice(0, 22).map((x: R) => `<tr><td>${esc(x.name)}</td><td class="num">${fmt(x.pop)}</td><td class="num hm" style="${heat(x.fsAccidents, maxFs)}">${x.fsAccidents}</td>
    <td class="num">${x.casualties}</td><td class="num">${x.pedFs}</td><td class="num">${x.nightFs}</td><td class="num hm" style="${heat(x.injPer1000 ?? 0, maxRate)}">${fmt(x.injPer1000, 2)}</td><td><span class="prio ${x.priority === "גבוהה" ? "hi" : x.priority === "בינונית" ? "mid" : "lo"}">${x.priority}</span></td></tr>`).join("");
  const iu = m.interurban;
  const body = `
  <div class="insight">המועצה כוללת <b>${m.settlements}</b> יישובים. במטריצה כל יישוב מדורג לפי היקף התאונות ולפי שיעורן ביחס לאוכלוסייה; עדיפות גבוהה = מעל החציון בשני הצירים ויש תאונות קטלניות או קשות.</div>
  <div class="card"><h3>מטריצת יישובים · ${yrs(r)}</h3><table class="t xs"><thead><tr><th>יישוב</th><th class="num">תושבים</th><th class="num">קטלניות וקשות</th><th class="num">הרוגים ופצועים קשה</th><th class="num">הולכי רגל</th><th class="num">בלילה</th><th class="num">ל־1,000 תושבים בשנה</th><th>עדיפות</th></tr></thead>
  <tbody>${rows}<tr class="me"><td>דרכים בין־עירוניות בשטח המועצה</td><td></td><td class="num">${iu.fsAccidents}</td><td class="num">${iu.casualties}</td><td class="num">${iu.pedFs}</td><td class="num">${iu.nightFs}</td><td></td><td></td></tr></tbody></table>
  ${m.rows.length > 22 ? `<div class="note">מוצגים 22 היישובים המובילים מתוך ${m.rows.length}.</div>` : ""}</div>
  <div class="insight">${iu.fsAccidents ? `<b>${pct((iu.fsAccidents / Math.max(1, iu.fsAccidents + m.rows.reduce((s: number, x: R) => s + x.fsAccidents, 0))) * 100)}</b> מהתאונות הקטלניות והקשות בשטח המועצה אירעו בדרכים הבין־עירוניות – ` : ""}היישובים בעדיפות גבוהה: <b>${esc(m.rows.filter((x: R) => x.priority === "גבוהה").slice(0, 5).map((x: R) => x.name).join(", ") || "—")}</b>.</div>
  ${srcNote(r, "תאונות ביישובים לפי סמל היישוב; דרכים בין־עירוניות – תאונות מחוץ ליישובים בשטח אזורי התנועה של המועצה. אוכלוסייה: קובץ היישובים של הלמ״ס.")}`;
  return page("מטריצת יישובים", `${r.meta.name} · מועצה אזורית`, body, r);
}

function pRoadHotspots(r: R): string {
  const h = r.hotspots?.roads;
  if (!h) return page("מוקדים בדרכים", "", missingBox(["accidents"]), r);
  const body = `
  <div class="card"><h3>דרכים בין־עירוניות מובילות בשטח המועצה</h3><table class="t sm"><thead><tr><th>#</th><th>כביש</th><th class="num">קטלניות וקשות</th><th class="num">מהן קטלניות</th></tr></thead><tbody>
  ${h.roads.map((x: R) => `<tr><td>${x.rank}</td><td>כביש ${x.road}</td><td class="num">${x.fsAccidents}</td><td class="num">${x.fatal}</td></tr>`).join("")}
  <tr class="me"><td></td><td>סה״כ בדרכים הבין־עירוניות</td><td class="num">${h.totalFs}</td><td class="num">${h.roads.reduce((t: number, x: R) => t + x.fatal, 0)}</td></tr></tbody></table></div>
  ${h.junctions.length ? `<div class="card"><h3>צמתים בין־עירוניים מובילים</h3><table class="t sm"><thead><tr><th>#</th><th>צומת</th><th class="num">קטלניות וקשות</th></tr></thead><tbody>
  ${h.junctions.map((x: R) => `<tr><td>${x.rank}</td><td>${esc(x.name)}</td><td class="num" style="text-align:center">${x.fatalSevere}</td></tr>`).join("")}</tbody></table></div>` : ""}
  <div class="insight">מוצגים 10 המוקדים המובילים; <b>הרשימה המלאה נמצאת ברלב״ד.</b> ${h.roads[0] ? `הדרך המובילה: <b>כביש ${h.roads[0].road}</b> – ${h.roads[0].fsAccidents} תאונות קטלניות וקשות.` : ""}</div>
  ${srcNote(r, "דרך לפי מספר הכביש בתיק התאונה. השיוך לשטח המועצה לפי אזורי התנועה של המודל הארצי.")}`;
  return page("מוקדים בדרכים הבין־עירוניות", `${r.meta.name} · ${yrs(r)}`, body, r);
}

function pRecs(r: R): string {
  const recs = r.recommendations;
  const body = `
  <div class="insight">ההמלצות נגזרות מהממצאים העיקריים בעלון ומדורגות לפי עוצמת החריגה. הן נקודת פתיחה לעבודה עם מהנדס התנועה ועם ועדת הבטיחות של הרשות.</div>
  <div class="recs">${recs.map((x: R, i: number) => `<div class="card rec"><h3><span class="recn">${i + 1}</span>${esc(x.topic)}</h3><div class="finding">${esc(x.finding)}</div>
    <ul>${x.actions.map((a: string) => `<li>${esc(a)}</li>`).join("")}</ul><div class="note">להרחבה: ${x.refs.map(esc).join(" · ")}</div></div>`).join("")}</div>
  ${srcNote(r, "המדריכים המוזכרים נמצאים בספריית מדריכי התכנון של הרלב״ד.")}`;
  return page("המלצות לטיפול", `${r.meta.name} · בעקבות האבחון`, body, r);
}

function pMicro(r: R, t: R, i: number): string {
  const L = ["א", "ב"][i] ?? String(i + 1);
  const body = `
  <div class="insight">נושא זה נבחר לניתוח עומק כי ${t.ratio >= 1 ? `הוא בולט ברשות: ${fmt(t.value, 1)}${t.unit.startsWith("%") ? "" : " "}${esc(t.unit)} לעומת ${fmt(t.national, 1)} – פי <b>${fmt(t.ratio, 2)}</b>` : `הוא מהנושאים המרכזיים ברשות (${fmt(t.value, 1)} ${esc(t.unit)}, ארצי ${fmt(t.national, 1)})`}.</div>
  <div class="kpis">${kpi(fmt(t.total), `תאונות קטלניות וקשות (${yrs(r)})`)}${kpi(fmt(t.byYear.reduce((s: number, x: R) => s + x.killed, 0)), "הרוגים", "red")}${kpi(fmt(t.byYear.reduce((s: number, x: R) => s + x.severe, 0)), "פצועים קשה", "orange")}</div>
  <div class="cols"><div class="card"><h3>לפי שנה</h3>${groupedColumns(t.byYear.map((x: R) => x.year), [{ name: "הרוגים", color: COLORS.fatal, values: t.byYear.map((x: R) => x.killed) }, { name: "פצועים קשה", color: COLORS.severe, values: t.byYear.map((x: R) => x.severe) }], { height: 150 })}
    <div class="legend"><span><i style="background:${COLORS.fatal}"></i>הרוגים</span><span><i style="background:${COLORS.severe}"></i>פצועים קשה</span></div></div>
  <div class="card"><h3>מאפייני ההיפגעות</h3>${hbars(t.breakdown.map((b: R) => ({ label: b.label, v: b.pct })), { unit: "%", decimals: 0 })}<div class="note">% מתאונות הנושא.</div></div></div>
  <div class="cols"><div class="card"><h3>המוקדים המובילים בנושא</h3><table class="t sm"><thead><tr><th>מקום</th><th></th><th class="num">תאונות</th></tr></thead><tbody>
    ${t.topPlaces.map((x: R) => `<tr><td>${esc(x.name)}</td><td>${x.junction ? "צומת" : ""}</td><td class="num">${x.accidents}</td></tr>`).join("") || `<tr><td colspan="3" class="hint">—</td></tr>`}</tbody></table></div>
  <div class="card"><h3>קרבה למוקדי פעילות (עד 150 מ׳)</h3>${t.near ? hbars(t.near.map((x: R) => ({ label: x.label, v: x.pct })), { unit: "%", decimals: 0 }) + `<div class="note">% מתאונות הנושא שאירעו עד 150 מ׳ מהמוקד.</div>`
    : `<div class="hint">יוצג כשייטענו שכבות מוסדות חינוך, תחנות אוטובוס, מרכזי גיל שלישי ומרכזי בילוי (לשונית הגדרות).</div>`}</div></div>
  ${t.ages ? `<div class="card"><h3>גיל ההרוגים והפצועים קשה</h3>${columnChart(t.ages.map((x: R) => x.label), t.ages.map((x: R) => x.n), undefined, { width: 480, height: 120 })}</div>` : ""}
  ${srcNote(r, "ניתוח עומק לנושאים שבהם הרשות חורגת ביותר מההשוואה הארצית. הרשימה המלאה של המוקדים נמצאת ברלב״ד.")}`;
  return page(`נספח ${L}: ${t.label}`, `${r.meta.name} · ניתוח עומק`, body, r);
}

function pAbout(r: R): string {
  const hasSf = r.meta.sources.some((s: R) => s.id === "superfile");
  const srcItems = r.meta.sources.filter((s: R) => s.id !== "streets" && !(hasSf && (s.id === "injured" || s.id === "involved")))
    .map((s: R) => `<li><b>${esc(SOURCE_LABEL[s.id] ?? s.id)}</b> <span class="hint">(${esc(String(s.uploaded_at).slice(0, 4))})</span>${SOURCE_URL[s.id] ? ` <a class="srclink" href="https://${SOURCE_URL[s.id]}">${SOURCE_URL[s.id]}</a>` : ""}</li>`).join("");
  return `<section class="page back">
  <div><h3>על העלון</h3><p>בעלון מוצגים עיקרי המגמות בבטיחות בדרכים ב${esc(r.meta.name)} בשנים ${yrs(r)}, לצד השוואה לרשויות דומות, כדי לזהות מוקדי סיכון, לעקוב אחר שינויים ולתעדף פעולות.</p></div>
  <div><h3>הגדרות</h3><ul>
   <li><b>תאונה קטלנית:</b> תאונה שבה נהרג לפחות אדם אחד.</li>
   <li><b>תאונה קשה:</b> תאונה שבה נפצע קשה לפחות אדם אחד ולא נהרג איש.</li>
   <li><b>תאונה חמורה:</b> תאונה קטלנית או קשה.</li>
   <li><b>נפגע חמור:</b> הרוג או פצוע קשה.</li>
   <li><b>תאונה קלה:</b> תאונה שבה נפצעו קל בלבד. תאונות קלות אינן חלק מהניתוח בעלון; ככל שהן מוזכרות, הדבר נעשה להקשר בלבד.</li>
   <li><b>נהג צעיר:</b> נהג עד גיל 24. <b>נהג חדש:</b> נהג שסומן בנתוני הרלב״ד כנהג חדש (ותק רישיון קצר).</li>
   <li><b>תאונה בצומת:</b> תאונה שאירעה בצומת או סמוך לו. <b>תאונה לא בצומת:</b> תאונה שאירעה לאורך הרחוב.</li>
   <li><b>תאונה במעגל תנועה:</b> תאונה בצומת, במרחק של עד 35 מ׳ ממעגל תנועה בשכבת משרד התחבורה.</li>
   <li><b>אורך רחוב:</b> ${r.hotspots?.streets?.lengthSource?.fromFile ? "חישוב צוות ה־GIS ברלב״ד על בסיס שכבת הרחובות של חברת מפה" : "לפי שכבת הרחובות של חברת מפה (GIS)"}; רחוב דו־מסלולי נספר פעם אחת.</li>
   <li><b>אזור תנועה:</b> יחידה מרחבית של המודל הארצי של משרד התחבורה ונתיבי ישראל.</li>
   <li><b>כלים זעירים חשמליים:</b> אופניים חשמליים וקורקינטים חשמליים.</li>
   <li><b>מב״א:</b> מנהל בטיחות אזורי.</li></ul></div>
  <div><h3>שיטה</h3><ul>
   <li><b>מקורות:</b> נתוני הרלב״ד, הלמ״ס, משטרת ישראל, מכון גרטנר ומשרד התחבורה, ותחקירי מנהלי בטיחות אזוריים (מב״אים) (פירוט ברשימת מקורות הנתונים להלן).</li>
   <li><b>תקופה:</b> ${yrs(r)}.</li>
   <li><b>היקף:</b> ${r.regional ? "כלל הדרכים בשטח המועצה (עירוניות ובין־עירוניות)" : "דרכים עירוניות"}. תאונה משויכת לרשות לפי סמל היישוב שבו אירעה.</li>
   <li><b>קבוצות השוואה:</b> לפי סיווג הלמ״ס, לפי מגזר וגודל אוכלוסייה. מקום 1 = השיעור הנמוך ביותר.</li>
   <li><b>נרמול:</b> שיעורי הנפגעים והתאונות מחושבים ל־10,000 תושבים בשנה, לפי האוכלוסייה ${r.meta.populationPerYearLoaded ? "בכל שנה" : "העדכנית ברשות"}; שיעורי אזורי תנועה ויישובים מחושבים ל־1,000 תושבים בשנה; שיעורים ברחובות מחושבים ל־1,000 מ׳ אורך רחוב.</li>
   <li><b>רמזור הרבעונים:</b> הרשויות בארץ מדורגות לארבעה רבעונים לפי השיעור. ירוק – הרבע בעל השיעור הנמוך ביותר, אדום – הרבע בעל השיעור הגבוה ביותר; העיגול הגדול מציין את רבעון הרשות.</li>
   <li><b>מוקדים:</b> מוצגים 10 המוקדים המובילים; הרשימה המלאה נמצאת ברלב״ד.</li></ul></div>
  <div class="boxed"><h3>מקורות הנתונים</h3><ul class="srcs">${srcItems}</ul></div>
  <div class="made">${SRC_CREDIT}. רשת הרחובות ושכבות הרקע: חברת מפה. הופק ב־${new Date(r.meta.generatedAt).toLocaleDateString("he-IL")}.</div>
  <div class="credit">מוגש על ידי חטיבת המידע והמחקר, הרשות הלאומית לבטיחות בדרכים</div>
  <div class="logos"><img class="mot" src="assets/mot.png" alt=""/><img src="assets/ralbad.png" alt=""/></div></section>`;
}

export { PALETTE };

