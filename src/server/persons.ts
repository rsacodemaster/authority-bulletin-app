// Sections built from the person-level files (injured / involved), once they are loaded:
//   residents vs non-residents, casualty ages in the unified bands (incl. 75+), young drivers.
import { db, q, q1, tableExists } from "./db.ts";
import { AGE_BANDS } from "./insights.ts";

let sfLinkKey = "";
/** Person-level file -> accident table. The file's accident number is a fictitious id and its coordinates are shifted by a few
 *  metres, so accidents are matched on year, month, locality, weekday and severity, then on the nearest unused accident within
 *  80 m (the exact Accident_GK when the accident table carries it). Result: table sf_link(acc, arow). */
function buildSfLink() {
  if (!tableExists("sf_persons") || !tableExists("accidents")) return;
  const key = String(q1<{ v: string | null }>("SELECT group_concat(uploaded_at) v FROM data_sources WHERE source_id IN ('accidents','superfile')")?.v ?? "");
  if (key === sfLinkKey && tableExists("sf_link")) return;
  const WD: Record<string, number> = { ראשון: 1, שני: 2, שלישי: 3, רביעי: 4, חמישי: 5, שישי: 6, שבת: 7 };
  const SEV: Record<string, number> = { קטלנית: 811, קשה: 812, קלה: 813 };
  const hasGk = (db.prepare("PRAGMA table_info(accidents)").all() as { name: string }[]).some((c) => c.name === "gk");
  const gk = new Map<number, number>();
  if (hasGk) for (const r of q("SELECT rowid id, gk FROM accidents WHERE gk IS NOT NULL")) gk.set(Number(r.gk), Number(r.id));
  type Cand = { id: number; x: number; y: number; used: boolean };
  const cand = new Map<string, Cand[]>();
  for (const r of q("SELECT rowid id, year, month, locality l, severity_code sc, weekday wd, x, y FROM accidents")) {
    const k = `${r.year}/${r.month}/${r.l}/${r.sc}/${r.wd}`;
    const c: Cand = { id: Number(r.id), x: Number(r.x ?? 0), y: Number(r.y ?? 0), used: false };
    const a = cand.get(k);
    if (a) a.push(c); else cand.set(k, [c]);
  }
  const sfa = q("SELECT acc, MIN(year) y, MIN(month_n) m, MIN(loc) l, MIN(x) x, MIN(y) yy, MIN(acc_sev) sev, MIN(weekday) wd FROM sf_persons GROUP BY acc");
  sfa.sort((p, r) => (SEV[String(p.sev)] ?? 9) - (SEV[String(r.sev)] ?? 9)); // fatal and severe first: the rarest, so the most constrained
  db.exec("DROP TABLE IF EXISTS sf_link; CREATE TABLE sf_link (acc INTEGER PRIMARY KEY, arow INTEGER)");
  const ins = db.prepare("INSERT INTO sf_link VALUES (?,?)");
  db.exec("BEGIN");
  const nearest = (lists: Cand[][], ax: number, ay: number, limit: number): Cand | null => {
    let best: Cand | null = null, bd = Infinity;
    for (const list of lists) for (const c of list) {
      if (c.used) continue;
      const d = ax > 0 && c.x > 0 ? Math.abs(c.x - ax) + Math.abs(c.y - ay) : 60; // no coordinates: accept the first unused one
      if (d < bd) { bd = d; best = c; }
    }
    return best && bd <= limit ? best : null;
  };
  const rest: typeof sfa = [];
  for (const a of sfa) {
    const exact = gk.get(Number(a.acc));
    if (exact !== undefined) { ins.run(Number(a.acc), exact); continue; }
    const list = cand.get(`${a.y}/${a.m}/${a.l}/${SEV[String(a.sev)] ?? ""}/${WD[String(a.wd)] ?? ""}`);
    const hit = list ? nearest([list], Number(a.x ?? 0), Number(a.yy ?? 0), 80) : null;
    if (hit) { hit.used = true; ins.run(Number(a.acc), hit.id); } else rest.push(a);
  }
  // second, looser pass for what is left: any weekday, up to 150 m (same year, month, locality and severity)
  const rest2: typeof sfa = [];
  const listsOf = (a: (typeof sfa)[number]) => [1, 2, 3, 4, 5, 6, 7].map((w) => cand.get(`${a.y}/${a.m}/${a.l}/${SEV[String(a.sev)] ?? ""}/${w}`)).filter((l): l is Cand[] => !!l);
  for (const a of rest) {
    const hit = nearest(listsOf(a), Number(a.x ?? 0), Number(a.yy ?? 0), 150);
    if (hit && Number(a.x ?? 0) > 0) { hit.used = true; ins.run(Number(a.acc), hit.id); } else rest2.push(a);
  }
  // third pass, regardless of coordinates: when exactly one unused accident of the same year, month, locality and severity is left
  for (const a of rest2) {
    const free = listsOf(a).flat().filter((c) => !c.used);
    if (free.length === 1) { free[0]!.used = true; ins.run(Number(a.acc), free[0]!.id); }
  }
  db.exec("COMMIT");
  sfLinkKey = key;
}

/** Link person rows to accident rows once per data version (the person-level file via sf_link, else CBS id, then Accident_Id,
 *  then Accident_Id with the last digit lost in Excel). Returns the share of linked rows. */
export function linkPersons(table: "injured" | "involved"): { linked: number; total: number } {
  if (!tableExists(table) || !tableExists("accidents")) return { linked: 0, total: 0 };
  buildSfLink();
  const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("arow")) db.exec(`ALTER TABLE ${table} ADD COLUMN arow INTEGER`);
  db.exec("CREATE INDEX IF NOT EXISTS idx_acc_aid ON accidents(accident_id); CREATE INDEX IF NOT EXISTS idx_acc_cbs ON accidents(cbs_id)");
  const viaSf = tableExists("sf_link") ? `(SELECT arow FROM sf_link WHERE sf_link.acc = ${table}.acc),` : "";
  db.exec(`UPDATE ${table} SET arow = COALESCE(${viaSf}
      (SELECT rowid FROM accidents WHERE cbs_id = ${table}.acc LIMIT 1),
      (SELECT rowid FROM accidents WHERE accident_id = ${table}.acc LIMIT 1),
      (SELECT rowid FROM accidents WHERE accident_id = (${table}.acc / 10) * 10 AND ${table}.acc > 1e15
         AND (SELECT COUNT(*) FROM accidents x WHERE x.accident_id = (${table}.acc / 10) * 10) = 1))`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_arow ON ${table}(arow)`);
  const r = q1(`SELECT COUNT(*) t, SUM(arow IS NOT NULL) l FROM ${table}`)!;
  return { linked: Number(r.l ?? 0), total: Number(r.t ?? 0) };
}

const bandsOf = (rows: Record<string, unknown>[]) => {
  const tot = rows.reduce((s, r) => s + Number(r.c), 0);
  return AGE_BANDS.map(([lo, hi, label]) => {
    const n = rows.filter((r) => Number(r.age) >= lo && Number(r.age) <= hi).reduce((s, r) => s + Number(r.c), 0);
    return { label, n, pct: tot ? (n / tot) * 100 : null };
  });
};

/** `L` is the authority's accident filter (with one `?`), `residentCodes` the settlement codes counted as "residents". */
export function personsSection(code: number, L: string, NAT: string, residentCodes: number[], years: number[], linkInfo: { injured: { linked: number; total: number }; involved: { linked: number; total: number } }) {
  const W = L.startsWith("rowid") ? L.replace(/^rowid/, "a.rowid") : L.replace(/\b(locality|is_urban)\b/g, "a.$1");
  const out: Record<string, unknown> = {};
  if (tableExists("injured") && linkInfo.injured.linked) {
    const res = residentCodes.join(",") || "-1";
    const r = q(`SELECT i.sev sev, SUM(i.res IN (${res})) resident, SUM(i.res IS NOT NULL AND i.res NOT IN (${res})) outside, SUM(i.res IS NULL) unknown
        FROM injured i JOIN accidents a ON a.rowid = i.arow WHERE ${W} GROUP BY 1`, code);
    const row = (s: number) => { const x = r.find((v) => Number(v.sev) === s); return { resident: Number(x?.resident ?? 0), outside: Number(x?.outside ?? 0), unknown: Number(x?.unknown ?? 0) }; };
    out.residents = { killed: row(1), severe: row(2), light: row(3) };
    const ages = q(`SELECT i.age age, COUNT(*) c FROM injured i JOIN accidents a ON a.rowid = i.arow WHERE ${W} AND i.sev IN (1,2) AND i.age IS NOT NULL GROUP BY 1`, code);
    const agesAll = q(`SELECT i.age age, COUNT(*) c FROM injured i JOIN accidents a ON a.rowid = i.arow WHERE ${W} AND i.age IS NOT NULL GROUP BY 1`, code);
    const nat = q(`SELECT i.age age, COUNT(*) c FROM injured i JOIN accidents a ON a.rowid = i.arow WHERE ${NAT.replace(/\bis_urban\b/g, "a.is_urban")} AND i.sev IN (1,2) AND i.age IS NOT NULL GROUP BY 1`);
    out.ages = { severe: bandsOf(ages), all: bandsOf(agesAll), national: bandsOf(nat) };
  }
  if (tableExists("involved") && linkInfo.involved.linked) {
    const yd = (where: string, ...p: number[]) => {
      const x = q1(`SELECT COUNT(DISTINCT a.rowid) acc, COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM involved v WHERE v.arow=a.rowid AND v.itype=1 AND v.age BETWEEN 17 AND 24) THEN a.rowid END) young
          FROM accidents a WHERE ${where} AND a.severity_code IN (811,812)`, ...p)!;
      return { accidents: Number(x.acc ?? 0), young: Number(x.young ?? 0), pct: Number(x.acc) ? (Number(x.young) / Number(x.acc)) * 100 : null };
    };
    const byYear = years.map((y) => ({ year: y, ...yd(`${W} AND a.year=?`, code, y) }));
    out.youngDrivers = { ...yd(W, code), national: yd(NAT.replace(/\bis_urban\b/g, "a.is_urban")), byYear,
      newDrivers: (() => {
        const x = q1(`SELECT COUNT(*) c FROM involved v JOIN accidents a ON a.rowid=v.arow WHERE ${W} AND a.severity_code IN (811,812) AND v.itype=1 AND v.lic IS NOT NULL AND v.lic < 2`, code);
        return Number(x?.c ?? 0);
      })() };
  }
  return Object.keys(out).length ? out : null;
}
