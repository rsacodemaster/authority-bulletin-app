// Dev helper: summary of the map + hotspot names for one authority.
import { buildReport } from "./report.ts";

const code = Number(process.argv[2] ?? 6600);
const t = Date.now();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const r: any = buildReport(code);
console.log(`built in ${Date.now() - t}ms`);
console.log(r.hotspots.streets.top.map((s: { name: string }) => s.name).join(" | "));
console.log(r.hotspots.junctions.top.map((s: { name: string; injuryAccidents: number }) => `${s.name}:${s.injuryAccidents}`).join(" | "));
const m = r.map;
console.log(m.missing ? m : { w: m.w, h: m.h, major: m.major.length, secondary: m.secondary.length, minor: m.minor.length, points: `${m.pointsShown}/${m.pointsTotal}`, junctions: m.junctions });
console.log(r.meta.warnings);
