// Dev helper: print parts of one authority's report. Usage: tsx src/server/try.ts <code> [section]
import { buildReport } from "./report.ts";
const code = Number(process.argv[2] ?? 6600), sec = process.argv[3];
const t = Date.now();
const r = buildReport(code) as Record<string, unknown> | null;
console.error(`${Date.now() - t}ms`);
const out = sec ? r?.[sec] : r;
console.log(JSON.stringify(out, (k, v) => (k === "minor" || k === "secondary" || k === "major" || k === "points" || k === "d" ? `[${String(v.length ?? "")}]` : v), 1).slice(0, 6000));
