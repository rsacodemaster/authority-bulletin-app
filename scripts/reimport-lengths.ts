import { importStreetLengths } from "../src/server/importers/street-lengths.ts";
const f = process.argv[2]!;
console.log(JSON.stringify(await importStreetLengths(f, f.split(/[\\/]/).pop()!)).slice(0, 600));
