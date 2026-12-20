// STR_SPEED_KPH (one record per street: CityCode, StreetCode, ToSpeedLimit) -> table street_speed(city, street, speed).
// Used to split the accidents on roads "up to 50 km/h" (the accident file has no finer code) into "up to 30" and the rest.
import fs from "node:fs";
import { db } from "../src/server/db.ts";

const file = process.argv[2]!;
const best = new Map<string, { city: number; street: number; speed: number }>();
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  const p = JSON.parse(line).properties as { CityCode: string; StreetCode: string; ToSpeedLimit: number | null };
  const city = Number(p.CityCode), street = Number(p.StreetCode), speed = Number(p.ToSpeedLimit);
  if (!city || !street || !(speed > 0)) continue;
  const k = city + "/" + street, e = best.get(k);
  if (!e || speed < e.speed) best.set(k, { city, street, speed }); // a street listed twice (split streets): the lower limit
}
db.exec("DROP TABLE IF EXISTS street_speed; CREATE TABLE street_speed (city INTEGER, street INTEGER, speed INTEGER); CREATE INDEX idx_street_speed ON street_speed(city, street);");
const ins = db.prepare("INSERT INTO street_speed VALUES (?,?,?)");
db.exec("BEGIN");
for (const e of best.values()) ins.run(e.city, e.street, e.speed);
db.exec("COMMIT");
console.log("street_speed rows:", best.size, "up to 30:", [...best.values()].filter((e) => e.speed <= 30).length);
