// One-off helper: load the Ministry of Transport roundabout / traffic-signal point layers from the GIS folder.
// The same import is available in the Settings tab; this is the command-line shortcut.
import { importRoundabouts, importSignals } from "../server/importers/infra.ts";

const dir = process.argv[2];
if (!dir) { console.error("usage: tsx src/tools/load-infra.ts <GIS folder>"); process.exit(1); }
console.log(await importRoundabouts(`${dir}/roundabout.csv`, "roundabout.csv"));
console.log(await importSignals(`${dir}/traffic_light_jnctn.csv`, "traffic_light_jnctn.csv"));
