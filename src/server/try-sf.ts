// Dev helper: print the Superfile analysis for one authority (default Holon) next to the national baseline.
import { sfSection } from "./superfile.ts";

const codes = (process.argv[2] ?? "6600").split(",").map(Number);
const t = Date.now();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const s: any = sfSection(codes);
console.log(`built in ${Date.now() - t}ms`);
const a = s.authority, n = s.national;
const pc = (x: number, tot: number) => (tot ? `${((x / tot) * 100).toFixed(1)}%` : "—");
console.log("persons/accidents/ksi/killed", a.persons, a.accidents, a.ksi, a.killed, "| national", n.persons, n.accidents, n.ksi, n.killed);
console.log("users (ksi):", a.users.map((u: { label: string; total: number }) => `${u.label}=${u.total} (${pc(u.total, a.ksi)} vs ${pc(n.users.find((x: { label: string }) => x.label === u.label).total, n.ksi)})`).join(" | "));
console.log("ages:", a.ages.labels.map((l: string, i: number) => `${l}=${a.ages.counts[i]}`).join(" "), "known", a.ages.known);
console.log("gender", JSON.stringify(a.gender), "nat", JSON.stringify(n.gender), "sector", JSON.stringify(a.sector), JSON.stringify(n.sector));
console.log("residents", JSON.stringify(a.residents), "away", JSON.stringify(a.residentsAway));
console.log("ped", JSON.stringify({ ...a.ped, place: a.ped.place.counts, way: a.ped.way.counts }), "\n nat place", JSON.stringify(n.ped.place.counts), "way", JSON.stringify(n.ped.way.counts));
console.log("matrix rows(victim) x cols(hitter):\n" + s.victims.map((v: { label: string }, i: number) => `${v.label.padEnd(26)} ${a.matrix[i].join("\t")}`).join("\n"));
console.log("nat ped row", JSON.stringify(n.matrix[0]));
console.log("drivers", JSON.stringify(a.drivers), "nat", JSON.stringify({ ...n.drivers, youngByYear: undefined, accByYear: undefined }));
console.log("time hours", a.time.hours.join(","), "wd", a.time.weekdays.join(","), "night", a.time.night);
console.log("junction", JSON.stringify(a.junction.control), a.junction.atJunction, "/", a.junction.accidents, "infra", JSON.stringify(a.infra));
