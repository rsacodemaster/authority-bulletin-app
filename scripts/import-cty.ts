// GISrael built-up areas (CTY.geojson, "IS_CTY") -> table built_up
//   TYPE 0  = the built-up area of a locality, 33 / 34 = industrial area (used to draw industry apart from residential areas on the maps)
// Usage: npx tsx scripts/import-cty.ts "<path to CTY.geojson>"
import fs from "node:fs";
import { db } from "../src/server/db.ts";
import { encodeParts } from "../src/server/geo.ts";

const file = process.argv[2];
if (!file) throw new Error("usage: npx tsx scripts/import-cty.ts <CTY.geojson>");
const fc = JSON.parse(fs.readFileSync(file, "utf8")) as { features: { properties: Record<string, unknown>; geometry: { type: string; coordinates: number[][][][] } | null }[] };
db.exec("DROP TABLE IF EXISTS built_up; CREATE TABLE built_up (city INTEGER, type INTEGER, name TEXT, area_m2 REAL, minx REAL, miny REAL, maxx REAL, maxy REAL, geom TEXT); CREATE INDEX built_up_city ON built_up(city);");
const ins = db.prepare("INSERT INTO built_up VALUES (?,?,?,?,?,?,?,?,?)");
let n = 0;
for (const f of fc.features) {
  if (!f.geometry) continue;
  const p = f.properties, polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates as unknown as number[][][]] : f.geometry.coordinates;
  const rings = polys.map((poly) => poly[0]!).filter((r) => r && r.length >= 4);
  if (!rings.length) continue;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of rings) for (const [x, y] of r) { if (x! < x0) x0 = x!; if (x! > x1) x1 = x!; if (y! < y0) y0 = y!; if (y! > y1) y1 = y!; }
  ins.run(Number(p.CITYCODE) || 0, Number(p.TYPE), String(p.cityname ?? p.citylabel ?? ""), Number(p.AREA) || 0, x0, y0, x1, y1, encodeParts(rings));
  n++;
}
console.log(`built_up: ${n} polygons`);
