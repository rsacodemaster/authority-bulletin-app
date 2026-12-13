// Dev helper: builds the report for every authority and reports failures.
import { buildReport, listAuthorities } from "./report.ts";

let ok = 0;
const bad: string[] = [];
const t = Date.now();
for (const a of listAuthorities()) {
  try {
    const r = buildReport(a.code);
    if (!r) throw new Error("null report");
    JSON.stringify(r);
    ok++;
  } catch (e) {
    bad.push(`${a.name} (${a.code}): ${e instanceof Error ? e.message : e}`);
  }
}
console.log(`${ok} ok, ${bad.length} failed in ${((Date.now() - t) / 1000).toFixed(1)}s`);
bad.slice(0, 10).forEach((b) => console.log(b));
