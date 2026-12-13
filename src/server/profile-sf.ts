// Dev helper: value profile of sf_persons and reconciliation with the accident table.
import { q, q1 } from "./db.ts";

const cols = ["acc_sev", "inj_sev", "road_user", "inv_type", "weight", "ped_place", "ped_way", "sector", "age_group", "gender", "young", "newdrv", "acc_type", "day_night", "at_junction", "control", "anchor", "light", "multi_road", "single_road", "road_cond", "infra"];
for (const c of cols) {
  const r = q(`SELECT ${c} v, COUNT(*) n FROM sf_persons GROUP BY 1 ORDER BY 2 DESC LIMIT 14`);
  console.log(`## ${c}: ` + r.map((x) => `${x.v ?? "∅"}=${x.n}`).join(" | "));
}
console.log("years", JSON.stringify(q("SELECT year, COUNT(*) n, COUNT(DISTINCT acc) a FROM sf_persons GROUP BY 1")));
console.log("accidents by severity (sf)", JSON.stringify(q("SELECT acc_sev, COUNT(DISTINCT acc) a FROM sf_persons GROUP BY 1")));
console.log("accidents table urban all", JSON.stringify(q("SELECT year, COUNT(*) n, SUM(severity_code=811) f, SUM(severity_code=812) s, SUM(severity_code=813) l FROM accidents WHERE is_urban=1 GROUP BY 1")));
console.log("sf accidents by year/sev", JSON.stringify(q("SELECT year, acc_sev, COUNT(DISTINCT acc) a FROM sf_persons GROUP BY 1,2")));
console.log("holon sf", JSON.stringify(q("SELECT year, COUNT(DISTINCT acc) a, COUNT(*) p FROM sf_persons WHERE loc=6600 GROUP BY 1")));
console.log("holon acc", JSON.stringify(q("SELECT year, COUNT(*) a FROM accidents WHERE locality=6600 AND is_urban=1 GROUP BY 1")));
console.log("rows per acc", JSON.stringify(q("SELECT n, COUNT(*) c FROM (SELECT COUNT(*) n FROM sf_persons GROUP BY acc) GROUP BY 1 ORDER BY 1 LIMIT 8")));
console.log("acc with >1 loc/year", JSON.stringify(q1("SELECT COUNT(*) c FROM (SELECT acc FROM sf_persons GROUP BY acc HAVING COUNT(DISTINCT loc)>1 OR COUNT(DISTINCT year)>1)")));
console.log("people-by-severity", JSON.stringify(q("SELECT inj_sev, COUNT(*) n FROM sf_persons WHERE acc IN (SELECT acc FROM sf_persons WHERE loc=6600) GROUP BY 1")));
