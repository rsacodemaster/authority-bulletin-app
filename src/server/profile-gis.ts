// Dev helper: profile the GISrael street network (one GeoJSON feature per line).
import fs from "node:fs";
import readline from "node:readline";

const file = process.argv[2]!;
const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8", highWaterMark: 1 << 20 }), crlfDelay: Infinity });
let total = 0, withCity = 0, holon = 0, bad = 0, coords = 0;
const roadTypes = new Map<string, number>();
const sample: unknown[] = [];
const holonStreets = new Map<string, Set<string>>();
const t = Date.now();
for await (const line of rl) {
  if (!line.startsWith('{"type":"Feature"')) continue;
  total++;
  let f: { properties: Record<string, unknown>; geometry: { type: string; coordinates: number[][][] } };
  try { f = JSON.parse(line.replace(/,$/, "")); } catch { bad++; continue; }
  const p = f.properties;
  if (p.CityCode !== null && p.CityCode !== undefined) {
    withCity++;
    if (Number(p.CityCode) === 6600) {
      holon++;
      const k = String(p.Street);
      const s = holonStreets.get(k) ?? new Set<string>();
      s.add(String(p.StreetCode));
      holonStreets.set(k, s);
      if (sample.length < 3) sample.push(p);
    }
  }
  roadTypes.set(String(p.RoadType), (roadTypes.get(String(p.RoadType)) ?? 0) + 1);
  for (const part of f.geometry?.coordinates ?? []) coords += part.length;
  if (total % 500000 === 0) console.error(total, `${((Date.now() - t) / 1000).toFixed(0)}s`);
}
console.log({ total, withCity, holon, bad, coords, ms: Date.now() - t });
console.log("roadTypes", [...roadTypes].sort((a, b) => b[1] - a[1]).slice(0, 12));
console.log("holon sample", JSON.stringify(sample[0]));
console.log("holon streets", holonStreets.size, [...holonStreets].slice(0, 15).map(([k, v]) => `${k}:${[...v].join("/")}`));
const want = ["514", "874", "56", "911", "505", "637", "304", "209"];
for (const [k, v] of holonStreets) if (want.some((w) => v.has(w))) console.log("match", k, [...v]);
