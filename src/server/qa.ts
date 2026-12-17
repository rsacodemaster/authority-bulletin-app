// Quality control: a fixed list of checks over every data source and over the bulletin calculations.
// Shown in the "בקרת איכות" tab and downloadable as a CSV control file (data/qa/qa-YYYY-MM-DD.csv).
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, q, q1, tableExists } from "./db.ts";
import { buildReport, listAuthorities } from "./report.ts";
import { buildZoneIndex } from "./zones.ts";

export type QaStatus = "ok" | "warn" | "fail" | "info";
export interface QaCheck { area: string; check: string; status: QaStatus; value: string; expected: string; note: string }

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : Number(v ?? 0));
const fmt = (v: number, d = 0) => v.toLocaleString("he-IL", { maximumFractionDigits: d, minimumFractionDigits: d });
const pctS = (a: number, b: number) => (b ? `${fmt((a / b) * 100, 1)}%` : "—");

export function runQa(opts: { full?: boolean } = {}): { checks: QaCheck[]; generatedAt: string; summary: Record<QaStatus, number> } {
  const C: QaCheck[] = [];
  const add = (area: string, check: string, status: QaStatus, value: string, expected = "", note = "") => C.push({ area, check, status, value, expected, note });
  const sources = new Map(q<{ source_id: string; filename: string; uploaded_at: string; row_count: number; detail: string }>("SELECT * FROM data_sources").map((r) => [r.source_id, r]));

  // ---- sources loaded ----
  for (const [id, label, required] of [["authorities", "קובץ הרשויות", true], ["accidents", "טבלת התאונות", true], ["hatzav", "נפגעים לפי רשות", true], ["gis", "רשת הרחובות", false],
    ["taz_zones", "אזורי תנועה – גבולות", false], ["taz_data", "אזורי תנועה – נתונים", false], ["roundabouts", "מעגלי תנועה", false], ["signals", "צמתים מרומזרים", false], ["superfile", "קובץ העל (מעורבים)", false], ["authority_master", "קובץ הרשויות הארצי (RASHUYOT_PR)", false]] as const) {
    const s = sources.get(id);
    add("מקורות", `${label} נטען`, s ? "ok" : required ? "fail" : "warn", s ? `${s.filename} · ${fmt(num(s.row_count))} שורות` : "לא נטען", "נטען", s ? `נטען ${String(s.uploaded_at).slice(0, 10)}` : "");
  }

  // ---- authorities ----
  const auths = listAuthorities();
  add("רשויות", "מספר רשויות", auths.length >= 250 ? "ok" : "warn", fmt(auths.length), "≈257");
  const noPop = auths.filter((a) => !a.pop);
  add("רשויות", "רשויות ללא אוכלוסייה", noPop.length ? "warn" : "ok", fmt(noPop.length), "0", noPop.slice(0, 5).map((a) => a.name).join(", "));

  // ---- accidents ----
  if (tableExists("accidents")) {
    const t = q1("SELECT COUNT(*) n, COUNT(DISTINCT accident_id) d, SUM(x>0 AND y>0) xy, SUM(is_urban=1) u, MIN(year) y0, MAX(year) y1 FROM accidents")!;
    const n = num(t.n);
    add("תאונות", "שנים בטבלה", "info", `${t.y0}–${t.y1}`);
    const years = q("SELECT year, COUNT(*) c FROM accidents GROUP BY year ORDER BY year").map((r) => [num(r.year), num(r.c)] as const);
    const gaps = years.slice(1).filter(([y], i) => y !== years[i]![0] + 1);
    add("תאונות", "רצף שנים ללא חורים", gaps.length ? "fail" : "ok", years.map(([y, c]) => `${y}: ${fmt(c)}`).join(" · "));
    const drops = years.slice(1).filter(([, c], i) => c < years[i]![1] * 0.7);
    add("תאונות", "שינוי חד בין שנים (ירידה מעל 30%)", drops.length ? "warn" : "ok", drops.map(([y]) => String(y)).join(", ") || "אין", "", "ירידה חדה עשויה להעיד על שנה חלקית");
    const dupCbs = num(q1("SELECT COUNT(*) c FROM (SELECT cbs_id FROM accidents WHERE cbs_id IS NOT NULL GROUP BY 1 HAVING COUNT(*)>1)")?.c);
    add("תאונות", "תאונות כפולות (מזהה למ״ס)", dupCbs ? "fail" : "ok", fmt(dupCbs), "0", "שורה כפולה מנפחת את הספירות");
    const trunc = num(q1("SELECT SUM(accident_id % 10 = 0) z FROM accidents")?.z);
    if (num(t.d) !== n)
      add("תאונות", "Accident_Id נחתך (16 ספרות; Excel שומר 15)", trunc === n ? "warn" : "fail", `${fmt(n - num(t.d))} מזהים חוזרים`, "0",
        trunc === n ? "כל המזהים מסתיימים ב־0 – הספרה האחרונה אבדה בשמירה ל־Excel. השורות עצמן שונות (מזהה הלמ״ס ייחודי), ולכן הספירות תקינות. מומלץ לייצא את הקובץ כ־CSV או לשמור את העמודה כטקסט." : "");
    add("תאונות", "תאונות עם קואורדינטות", num(t.xy) / n >= 0.95 ? "ok" : "warn", pctS(num(t.xy), n), "≥95%");
    const sevBad = num(q1("SELECT COUNT(*) c FROM accidents WHERE (severity_code=811 AND killed=0) OR (severity_code=812 AND (severe=0 OR killed>0))")?.c);
    add("תאונות", "עקביות חומרה מול מספר נפגעים", sevBad ? "warn" : "ok", fmt(sevBad), "0", "קוד חומרה 811 ללא הרוג, או 812 ללא פצוע קשה");
    const codes = new Set(auths.map((a) => a.code));
    const urbanLoc = q("SELECT locality l, COUNT(*) c FROM accidents WHERE is_urban=1 GROUP BY 1");
    const matched = urbanLoc.filter((r) => codes.has(num(r.l))).reduce((s, r) => s + num(r.c), 0);
    add("תאונות", "תאונות עירוניות ששויכו לרשות (עירייה/מועצה מקומית)", "info", pctS(matched, num(t.u)), "", "השאר ביישובים של מועצות אזוריות");
    const outXY = num(q1("SELECT COUNT(*) c FROM accidents WHERE x>0 AND (x<100000 OR x>300000 OR y<350000 OR y>800000)")?.c);
    add("תאונות", "קואורדינטות מחוץ לגבולות ישראל", outXY ? "warn" : "ok", fmt(outXY), "0");
  }

  // ---- accid_muni ----
  if (tableExists("hatzav")) {
    const codes = new Set(auths.map((a) => a.code));
    const hz = q("SELECT DISTINCT MUNICODE c FROM hatzav").map((r) => num(r.c));
    const m = hz.filter((c) => codes.has(c)).length;
    add("נפגעים לפי רשות", "רשויות בקובץ שזוהו בקובץ הרשויות", m / hz.length >= 0.9 ? "ok" : "warn", `${m} מתוך ${hz.length}`);
    const ym = num(q1("SELECT MAX(YEARMONTH) m FROM hatzav")?.m);
    add("נפגעים לפי רשות", "חודש עדכון אחרון", "info", `${String(ym).slice(4)}/${String(ym).slice(0, 4)}`);
  }

  // ---- GIS ----
  if (tableExists("gis_segments")) {
    const hasLen = tableExists("street_stats");
    add("רשת הרחובות", "אורכי רחובות חושבו", hasLen ? "ok" : "warn", hasLen ? "כן" : "לא", "כן", hasLen ? "" : "יש לטעון מחדש את ISR_STR.geojson כדי לחשב אורכים, מהירויות ונתיבים");
    if (hasLen && tableExists("accidents")) {
      const r = q1(`SELECT COUNT(*) t, SUM(EXISTS(SELECT 1 FROM street_stats s WHERE s.city=a.locality AND s.street=a.street1)) m
        FROM accidents a WHERE is_urban=1 AND severity_code IN (811,812) AND is_junction=0 AND street1>0`)!;
      add("רשת הרחובות", "תאונות לאורך רחוב שנמצא להן אורך רחוב", num(r.m) / num(r.t) >= 0.9 ? "ok" : "warn", pctS(num(r.m), num(r.t)), "≥90%");
      if (tableExists("street_lengths")) {
        const f = q1(`SELECT COUNT(*) t, SUM(EXISTS(SELECT 1 FROM street_lengths s WHERE s.city=a.locality AND s.street=a.street1)) m
          FROM accidents a WHERE is_urban=1 AND severity_code IN (811,812) AND is_junction=0 AND street1>0`)!;
        add("רשת הרחובות", "תאונות לאורך רחוב שנמצא להן אורך בקובץ אורכי הרחובות", num(f.m) / num(f.t) >= 0.9 ? "ok" : "warn", pctS(num(f.m), num(f.t)), "≥90%");
        const fb = q1(`SELECT COUNT(*) c FROM (SELECT DISTINCT locality, street1 FROM accidents a WHERE is_urban=1 AND severity_code IN (811,812) AND is_junction=0 AND street1>0
          AND NOT EXISTS (SELECT 1 FROM street_lengths s WHERE s.city=a.locality AND s.street=a.street1))`)!;
        add("רשת הרחובות", "רחובות עם תאונות שאין להם אורך בקובץ (אורך מ־GIS, או חסר)", "info", fmt(num(fb.c)), "", "רחובות ביישובים שאינם בקובץ (חלק מהמועצות המקומיות) או שאינם בו; לרחובות אלה האורך נלקח משכבת ה־GIS");
      } else add("רשת הרחובות", "קובץ אורכי הרחובות", "warn", "לא נטען", "נטען", "האורכים נלקחים משכבת ה־GIS (עד פי 2 לרחובות דו־מסלוליים)");
      const d = q1("SELECT SUM(dual_segs>0) dual, COUNT(*) n, SUM(speed IS NOT NULL) sp, SUM(lanes IS NOT NULL) ln FROM street_stats")!;
      add("רשת הרחובות", "רחובות עם מהירות מותרת", num(d.sp) / num(d.n) > 0.5 ? "ok" : "warn", pctS(num(d.sp), num(d.n)));
      add("רשת הרחובות", "רחובות עם מספר נתיבים", "info", pctS(num(d.ln), num(d.n)), "", "סימון נתיבים קיים בעיקר בדרכים ראשיות");
    }
  }

  // ---- traffic zones ----
  if (tableExists("taz_zones") && tableExists("taz_data")) {
    const z = num(q1("SELECT COUNT(*) c FROM taz_zones")?.c);
    add("אזורי תנועה", "מספר אזורים", z === 1381 ? "ok" : "warn", fmt(z), "1,381");
    const miss = num(q1("SELECT COUNT(*) c FROM taz_zones z WHERE NOT EXISTS (SELECT 1 FROM taz_data d WHERE d.taz=z.taz)")?.c);
    add("אזורי תנועה", "אזורים ללא נתוני אוכלוסייה", miss ? "fail" : "ok", fmt(miss), "0");
    const ageBad = num(q1("SELECT COUNT(*) c FROM taz_data WHERE ABS((M014+F014+M1519+F1519+M2024+F2024+M2534+F2534+M3564+F3564+M65P+F65P) - Pop) > 1")?.c);
    add("אזורי תנועה", "סכום קבוצות הגיל = אוכלוסייה", ageBad ? "warn" : "ok", fmt(ageBad) + " חריגות", "0");
    const secBad = num(q1("SELECT COUNT(*) c FROM taz_data WHERE ABS(Jew+Haredi+Arab - Pop) > 1")?.c);
    add("אזורי תנועה", "סכום המגזרים = אוכלוסייה", secBad ? "warn" : "ok", fmt(secBad) + " חריגות", "0");
    const tazPop = num(q1("SELECT SUM(Pop) p FROM taz_data WHERE scenario='base'")?.p);
    const cbs = auths.reduce((s, a) => s + a.pop, 0);
    add("אזורי תנועה", "אוכלוסיית שנת הבסיס מול סך הרשויות (למ״ס)", "info", `${fmt(tazPop)} מול ${fmt(cbs)}`, "", "שנת הבסיס של המודל 2020; כולל אזורים ביהודה ושומרון וברשות הפלסטינית");
    const zi = buildZoneIndex(auths);
    if (zi) {
      add("אזורי תנועה", "תאונות עם מיקום ששויכו לאזור", zi.stats.accInZone / zi.stats.accWithXY >= 0.98 ? "ok" : "warn", pctS(zi.stats.accInZone, zi.stats.accWithXY), "≥98%");
      add("אזורי תנועה", "רשויות שקושרו לאזורי תנועה", "info", `${zi.authZones.size} מתוך ${auths.length}`, "", "רשויות קטנות חולקות אזור עם יישובים אחרים");
      const odd = [...zi.factor].filter(([, f]) => f < 0.8 || f > 1.25).map(([c, f]) => `${auths.find((a) => a.code === c)?.name}: ${f.toFixed(2)}`);
      const big = [...zi.factor].filter(([c, f]) => (zi.authZones.get(c)?.length ?? 0) >= 5 && (f < 0.8 || f > 1.25));
      add("אזורי תנועה", "מקדם כיול אוכלוסייה חריג (מתחת ל־0.8 או מעל 1.25)", big.length ? "warn" : "ok", `${odd.length} רשויות (${big.length} עם עמוד אזורים)`, "", odd.slice(0, 12).join(" · "));
    }
  }

  // ---- settlements, ages, person files, POI ----
  if (tableExists("localities")) {
    const loc = q1("SELECT COUNT(*) n, COUNT(DISTINCT auth_code) a FROM localities")!;
    const councils = auths.filter((a) => /מועצה אזורית/.test(a.status));
    const codes = new Set(q("SELECT DISTINCT auth_code c FROM localities").map((r) => num(r.c)));
    const miss = councils.filter((c) => !codes.has(c.code));
    add("יישובים", "מועצות אזוריות שנמצאו בקובץ היישובים", miss.length ? "warn" : "ok", `${councils.length - miss.length} מתוך ${councils.length}`, "כולן", miss.map((m) => m.name).join(", "));
    add("יישובים", "יישובים בקובץ", "info", fmt(num(loc.n)));
    if (tableExists("accidents")) {
      const r = q1("SELECT COUNT(*) t, SUM(EXISTS(SELECT 1 FROM localities l WHERE l.code=a.locality)) m FROM accidents a WHERE locality>0")!;
      add("יישובים", "תאונות שסמל היישוב שלהן נמצא בקובץ היישובים", num(r.m) / num(r.t) >= 0.98 ? "ok" : "warn", pctS(num(r.m), num(r.t)), "≥98%");
    }
  }
  if (tableExists("pop_bands")) {
    const r = q1(`SELECT SUM(total) t FROM pop_bands WHERE sa='סה"כ'`)!;
    add("גילאים", "סך האוכלוסייה בקובץ הגיל הבודד", "info", fmt(num(r.t)));
  }
  for (const [t, l] of [["injured", "קובץ נפגעים"], ["involved", "קובץ מעורבים"]] as const) {
    if (!tableExists(t)) { add(l, "נטען", "warn", "לא נטען", "נטען", t === "injured" ? "נדרש לתושבים / תושבי חוץ ולגילאים מפורטים" : "נדרש לנהגים צעירים"); continue; }
    const hasArow = (q(`PRAGMA table_info(${t})`) as { name: string }[]).some((c) => c.name === "arow");
    const r = q1(`SELECT COUNT(*) n${hasArow ? ", SUM(arow IS NOT NULL) l" : ""}, SUM(age IS NULL) noage FROM ${t}`)!;
    if (hasArow) add(l, "שורות שקושרו לתאונה בטבלת התאונות", num(r.l) / num(r.n) >= 0.95 ? "ok" : "warn", pctS(num(r.l), num(r.n)), "≥95%", "קישור לפי מזהה הלמ״ס או Accident_Id");
    add(l, "שורות ללא גיל", num(r.noage) / num(r.n) <= 0.1 ? "ok" : "warn", pctS(num(r.noage), num(r.n)), "≤10%");
    if (t === "injured") {
      const x = q1("SELECT SUM(sev IS NULL) ns, SUM(res IS NULL) nr FROM injured")!;
      add(l, "שורות ללא חומרת פגיעה", num(x.ns) ? "warn" : "ok", fmt(num(x.ns)), "0");
      add(l, "שורות ללא יישוב מגורים", "info", pctS(num(x.nr), num(r.n)));
    }
  }
  if (tableExists("poi")) for (const r of q("SELECT kind, COUNT(*) c FROM poi GROUP BY 1")) add("מוקדי פעילות", String(r.kind), "info", fmt(num(r.c)) + " נקודות");

  // ---- Superfile (person level) ----
  if (!tableExists("sf_persons")) {
    add("קובץ העל", "נטען", "warn", "לא נטען", "נטען", "נדרש לעמודי משתמשי הדרך, הולכי הרגל והנהגים");
  } else {
    const t = q1("SELECT COUNT(*) n, COUNT(DISTINCT acc) a, COUNT(DISTINCT pid) p, MIN(year) y0, MAX(year) y1 FROM sf_persons")!;
    add("קובץ העל", "מעורבים · תאונות · שנים", "info", `${fmt(num(t.n))} · ${fmt(num(t.a))} · ${t.y0}–${t.y1}`);
    add("קובץ העל", "מפתח המעורב ייחודי", num(t.p) === num(t.n) ? "ok" : "fail", `${fmt(num(t.n) - num(t.p))} כפילויות`, "0");
    const noMonth = num(q1("SELECT COUNT(*) c FROM sf_persons WHERE month_n IS NULL OR month_n = 0")?.c);
    add("קובץ העל", "חודש התאונה זוהה בכל השורות", noMonth ? "fail" : "ok", `${fmt(noMonth)} שורות ללא חודש`, "0", "שם חודש משובש בקובץ (למשל ״אוקטובר״) מפיל את הקישור לטבלת התאונות");
    if (tableExists("sf_link") && tableExists("accidents")) {
      const lk = q1("SELECT (SELECT COUNT(DISTINCT acc) FROM sf_persons) t, (SELECT COUNT(*) FROM sf_link) l, (SELECT COUNT(DISTINCT s.acc) FROM sf_persons s JOIN sf_link k ON k.acc=s.acc WHERE s.acc_sev='קטלנית') lf, (SELECT COUNT(DISTINCT acc) FROM sf_persons WHERE acc_sev='קטלנית') tf")!;
      add("קובץ העל", "תאונות שקושרו לטבלת התאונות (למודל הגילאים בניתוחי העומק)", num(lk.l) / num(lk.t) >= 0.9 ? "ok" : "warn", `${pctS(num(lk.l), num(lk.t))} · קטלניות ${pctS(num(lk.lf), num(lk.tf))}`, "≥90%", "הקישור לפי שנה, חודש, יישוב, יום בשבוע, חומרה וקואורדינטות; תאונות חדשות מהטבלה אינן מקושרות");
    }
    const incons = num(q1("SELECT COUNT(*) c FROM (SELECT acc FROM sf_persons GROUP BY acc HAVING COUNT(DISTINCT loc)>1 OR COUNT(DISTINCT year)>1 OR COUNT(DISTINCT acc_sev)>1)")?.c);
    add("קובץ העל", "מאפייני תאונה זהים בכל שורות התאונה (יישוב, שנה, חומרה)", incons ? "fail" : "ok", `${fmt(incons)} תאונות לא עקביות`, "0");
    if (tableExists("accidents")) {
      // reconcile with the accident table: accidents by year and severity, and casualties by year (urban roads)
      const a = new Map(q("SELECT year y, severity_code s, COUNT(*) c FROM accidents WHERE is_urban=1 GROUP BY 1,2").map((r) => [`${r.y}/${r.s}`, num(r.c)]));
      const s = q("SELECT year y, acc_sev v, COUNT(DISTINCT acc) c FROM sf_persons GROUP BY 1,2");
      const code = (v: unknown) => (v === "קטלנית" ? 811 : v === "קשה" ? 812 : 813);
      const diffs = s.map((r) => { const k = `${r.y}/${code(r.v)}`; const x = a.get(k) ?? 0; return { k, sf: num(r.c), acc: x, pct: x ? Math.abs(num(r.c) - x) / x : 1 }; });
      const heavy = diffs.filter((d) => !d.k.endsWith("/813"));
      const worst = heavy.reduce((m, d) => (d.pct > m.pct ? d : m), { k: "", sf: 0, acc: 0, pct: 0 });
      add("קובץ העל", "תאונות קטלניות וקשות לפי שנה מול טבלת התאונות", worst.pct <= 0.01 ? "ok" : worst.pct <= 0.03 ? "warn" : "fail", worst.k ? `סטייה מרבית ${(worst.pct * 100).toFixed(1)}% (${worst.k}: ${worst.sf} מול ${worst.acc})` : "תואם", "≤1%", "הקובץ והטבלה נמשכו בזמנים שונים; סטיות קטנות צפויות");
      const light = diffs.filter((d) => d.k.endsWith("/813")).reduce((m, d) => Math.max(m, d.pct), 0);
      add("קובץ העל", "תאונות קלות לפי שנה מול טבלת התאונות", light <= 0.02 ? "ok" : "warn", `סטייה מרבית ${(light * 100).toFixed(1)}%`, "≤2%");
      const k1 = q1("SELECT SUM(inj_sev='הרוג') k, SUM(inj_sev='פצוע קשה') s FROM sf_persons")!;
      const k2 = q1("SELECT SUM(killed) k, SUM(severe) s FROM accidents WHERE is_urban=1")!;
      const dK = Math.abs(num(k1.k) - num(k2.k)) / Math.max(1, num(k2.k)), dS = Math.abs(num(k1.s) - num(k2.s)) / Math.max(1, num(k2.s));
      add("קובץ העל", "הרוגים ופצועים קשה: אנשים בקובץ מול הטבלה", Math.max(dK, dS) <= 0.02 ? "ok" : "warn", `הרוגים ${fmt(num(k1.k))} מול ${fmt(num(k2.k))} · פצועים קשה ${fmt(num(k1.s))} מול ${fmt(num(k2.s))}`, "סטייה ≤2%");
    }
    const unk = (col: string, ...bad: string[]) => num(q1(`SELECT SUM(${col} IS NULL OR ${col} IN (${bad.map((b) => `'${b}'`).join(",")})) c FROM sf_persons`)?.c);
    const n = num(t.n);
    add("קובץ העל", "גיל לא ידוע", "info", pctS(unk("age_group", "לא ידוע", "לא ידוע טכני"), n), "", "מוחרג מהאחוזים בעמודי הגיל");
    add("קובץ העל", "מגדר לא ידוע", "info", pctS(unk("gender", "לא ידוע", "לא ידוע טכני"), n));
    add("קובץ העל", "חברה (מגזר) לא ידועה", "info", pctS(unk("sector", "לא ידוע", "לא ידוע טכני"), n));
    add("קובץ העל", "מעורבים בלי יישוב מגורים", "info", pctS(num(q1("SELECT SUM(res IS NULL OR res<=0) c FROM sf_persons")?.c), n));
    const xy = num(q1("SELECT COUNT(DISTINCT acc) c FROM sf_persons WHERE x IS NULL OR x<=0")?.c);
    add("קובץ העל", "תאונות ללא קואורדינטות", xy / Math.max(1, num(t.a)) < 0.03 ? "ok" : "warn", `${fmt(xy)} (${pctS(xy, num(t.a))})`, "<3%");
    const ped = num(q1("SELECT COUNT(*) c FROM sf_persons WHERE road_user='הולך רגל' AND inv_type<>'הולך רגל'")?.c);
    add("קובץ העל", "עקביות: משתמש דרך ״הולך רגל״ = סוג מעורב ״הולך רגל״", ped ? "warn" : "ok", fmt(ped), "0");
    const unmapped = q("SELECT road_user v, COUNT(*) c FROM sf_persons GROUP BY 1").filter((r) => !["הולך רגל", "רכב פרטי", "מונית", "אופנוע וקטנוע", "אופניים חשמליים", "קורקינט חשמלי", "אופניים", "רכב מסחרי ומשאית", "טרקטור", "ממונע לא מרושין אחר", "אוטובוס", "אוטובוס זעיר", "אחר", "לא ידוע", "אמבולנס", "רכבת", "רכב עבודה", "גרור / נתמך"].includes(String(r.v)));
    add("קובץ העל", "ערכי משתמש דרך שלא מופו לקבוצה", unmapped.length ? "warn" : "ok", unmapped.length ? unmapped.map((r) => `${r.v} (${r.c})`).join(", ") : "אין", "0", "ערך חדש בקובץ ייספר תחת ״אחר / לא ידוע״ עד שיוגדר");
    const sev = q("SELECT inj_sev v FROM sf_persons GROUP BY 1").map((r) => String(r.v)).filter((v) => !["הרוג", "פצוע קשה", "פצוע קל", "לא ידוע", "לא ידוע טכני"].includes(v));
    add("קובץ העל", "ערכי חומרת פגיעה לא מוכרים", sev.length ? "fail" : "ok", sev.join(", ") || "אין", "0", "חומרת הפגיעה קובעת מי נספר כהרוג או פצוע קשה");
    // per authority: casualties in the Superfile vs the accident table (authorities with at least 20 casualties)
    if (tableExists("accidents")) {
      const sfK = new Map(q("SELECT loc, COUNT(*) c FROM sf_persons WHERE inj_sev IN ('הרוג','פצוע קשה') GROUP BY loc").map((r) => [num(r.loc), num(r.c)]));
      const aK = q("SELECT locality l, SUM(killed+severe) c FROM accidents WHERE is_urban=1 GROUP BY 1").filter((r) => num(r.c) >= 20);
      const off = aK.filter((r) => Math.abs((sfK.get(num(r.l)) ?? 0) - num(r.c)) / num(r.c) > 0.1);
      add("קובץ העל", "רשויות עם סטייה של מעל 10% בהרוגים ופצועים קשה מול הטבלה", off.length ? "warn" : "ok", `${off.length} מתוך ${aK.length}`, "0", off.slice(0, 5).map((r) => `${r.l}: ${sfK.get(num(r.l)) ?? 0} מול ${r.c}`).join(" · "));
    }
  }

  // ---- infrastructure ----
  if (tableExists("infra_points")) {
    for (const [k, l] of [["roundabout", "מעגלי תנועה"], ["signal", "צמתים מרומזרים"]] as const) {
      const c = num(q1("SELECT COUNT(*) c FROM infra_points WHERE kind=?", k)?.c);
      add("תשתית", `נקודות ${l}`, c ? "ok" : "warn", fmt(c));
    }
  }

  // ---- bulletin build ----
  if (opts.full && tableExists("accidents")) {
    let ok = 0; const bad: string[] = [];
    const recon: string[] = [];
    for (const a of auths) {
      try {
        const r = buildReport(a.code) as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
        if (!r) throw new Error("null");
        JSON.stringify(r);
        ok++;
        // reconciliation: accidents by year (page 3) = accidents in the table for the authority
        const acc = r.accidents;
        if (acc && !acc.missing) {
          // regional councils: the report's scope (settlements + interurban roads in the council's zones) is left in temp.scope
          const direct = r.regional
            ? num(q1("SELECT COUNT(*) c FROM accidents WHERE rowid IN (SELECT rid FROM temp.scope) AND severity_code IN (811,812)")?.c)
            : num(q1("SELECT COUNT(*) c FROM accidents WHERE locality=? AND is_urban=1 AND severity_code IN (811,812)", a.code)?.c);
          const shown = acc.totals.fatal + acc.totals.severe;
          if (direct !== shown) recon.push(`${a.name}: ${shown}≠${direct}`);
        }
      } catch (e) { bad.push(`${a.name}: ${e instanceof Error ? e.message : e}`); }
    }
    add("עלון", "הפקת עלון לכל הרשויות", bad.length ? "fail" : "ok", `${ok} תקין, ${bad.length} נכשלו`, "0 נכשלו", bad.slice(0, 5).join(" · "));
    add("עלון", "התאמה: תאונות קטלניות וקשות בעלון = ספירה ישירה בטבלה", recon.length ? "fail" : "ok", recon.length ? `${recon.length} אי־התאמות` : "תואם בכל הרשויות", "", recon.slice(0, 5).join(" · "));
  }

  const summary = { ok: 0, warn: 0, fail: 0, info: 0 } as Record<QaStatus, number>;
  for (const c of C) summary[c.status]++;
  return { checks: C, generatedAt: new Date().toISOString(), summary };
}

const STATUS_HE: Record<QaStatus, string> = { ok: "תקין", warn: "אזהרה", fail: "שגיאה", info: "מידע" };
export function qaCsv(res: ReturnType<typeof runQa>): string {
  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [["תחום", "בדיקה", "סטטוס", "ערך", "צפוי", "הערה"].map(esc).join(",")];
  for (const c of res.checks) lines.push([c.area, c.check, STATUS_HE[c.status], c.value, c.expected, c.note].map(esc).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Writes the control file to data/qa/ and returns its path. */
export function saveQa(res: ReturnType<typeof runQa>): string {
  const dir = path.join(DATA_DIR, "qa");
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `qa-${res.generatedAt.slice(0, 10)}.csv`);
  fs.writeFileSync(f, qaCsv(res));
  return f;
}

// CLI: npm run qa
if (process.argv[1] && /qa\.ts$/.test(process.argv[1])) {
  const res = runQa({ full: true });
  for (const c of res.checks) console.log(`[${STATUS_HE[c.status]}] ${c.area} · ${c.check}: ${c.value}${c.note ? " – " + c.note : ""}`);
  console.log(res.summary, "→", saveQa(res));
}
