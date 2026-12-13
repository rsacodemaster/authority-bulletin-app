// Usage: npm run seed -- <sourceId> <file>
import { byId } from "./sources.ts";
import path from "node:path";

const [id, file] = process.argv.slice(2);
const src = id ? byId(id) : undefined;
if (!src || !file) {
  console.error("usage: npm run seed -- <sourceId> <file>");
  process.exit(1);
}
const t = Date.now();
const r = await src.run(path.resolve(file), path.basename(file));
console.log(`${id}: ${r.rows} rows ${r.detail ?? ""} in ${((Date.now() - t) / 1000).toFixed(1)}s`);
