// Ministry of Transport point layers (data.gov.il, ITM coordinates):
//   roundabout.csv          -> infra_points(kind='roundabout')
//   traffic_light_jnctn.csv -> infra_points(kind='signal')
// Used to classify junction accidents (signalised / roundabout / other), as in the Holon 2026 bulletin:
// a junction accident within 35 m of a roundabout counts as a roundabout accident.
import { db, recordSource } from "../db.ts";
import type { ImportResult } from "../sources.ts";
import { readCsv, toNum } from "./csvutil.ts";

function importPoints(kind: "roundabout" | "signal", label: string) {
  return async (file: string, filename: string): Promise<ImportResult> => {
    const { header, rows } = readCsv(file);
    const ix = header.findIndex((h) => h.toUpperCase() === "X"), iy = header.findIndex((h) => h.toUpperCase() === "Y");
    const ic = header.findIndex((h) => h.toUpperCase() === "CITYCODE");
    if (ix < 0 || iy < 0) throw new Error(`נדרשות עמודות X ו־Y (רשת ישראל החדשה). עמודות בקובץ: ${header.join(", ")}`);
    db.exec("BEGIN");
    try {
      db.exec("CREATE TABLE IF NOT EXISTS infra_points (kind TEXT, x REAL, y REAL, city INTEGER)");
      db.prepare("DELETE FROM infra_points WHERE kind=?").run(kind);
      const ins = db.prepare("INSERT INTO infra_points VALUES (?,?,?,?)");
      let n = 0;
      for (const r of rows) {
        const x = toNum(r[ix]), y = toNum(r[iy]);
        if (x === null || y === null || x < 100000 || x > 300000 || y < 350000 || y > 800000) continue;
        ins.run(kind, x, y, ic >= 0 ? toNum(r[ic]) : null);
        n++;
      }
      if (!n) throw new Error("לא נמצאו נקודות עם קואורדינטות תקינות.");
      db.exec("CREATE INDEX IF NOT EXISTS idx_infra ON infra_points(kind, x, y)");
      db.exec("COMMIT");
      recordSource(kind === "roundabout" ? "roundabouts" : "signals", filename, n, `${n.toLocaleString("he-IL")} ${label}`);
      return { rows: n, detail: `${n} ${label}` };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
}

export const importRoundabouts = importPoints("roundabout", "מעגלי תנועה");
export const importSignals = importPoints("signal", "צמתים מרומזרים");
