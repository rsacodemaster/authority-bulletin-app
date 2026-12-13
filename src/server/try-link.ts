// Dev helper: link quality between the person-level file and the accident table.
import { linkPersons } from "./persons.ts";
import { q } from "./db.ts";

const t = Date.now();
console.log("injured", linkPersons("injured"), "involved", linkPersons("involved"), `${Date.now() - t}ms`);
console.log("accidents linked", JSON.stringify(q("SELECT COUNT(*) total, SUM(arow IS NOT NULL) linkedAcc FROM (SELECT acc, MAX(arow) arow FROM injured GROUP BY acc)")));
console.log("severity agreement", JSON.stringify(q(`SELECT s.acc_sev v, SUM(a.severity_code = CASE s.acc_sev WHEN 'קטלנית' THEN 811 WHEN 'קשה' THEN 812 ELSE 813 END) same, COUNT(*) n
  FROM (SELECT acc, MIN(acc_sev) acc_sev FROM sf_persons GROUP BY acc) s JOIN sf_link l ON l.acc = s.acc JOIN accidents a ON a.rowid = l.arow GROUP BY 1`)));
console.log("unlinked by severity", JSON.stringify(q("SELECT s.acc_sev v, COUNT(*) n FROM (SELECT acc, MIN(acc_sev) acc_sev FROM sf_persons GROUP BY acc) s LEFT JOIN sf_link l ON l.acc = s.acc WHERE l.acc IS NULL GROUP BY 1")));
