// Packs / unpacks the large data files so that the repository stays under GitHub's 100 MB per-file limit.
//   tsx src/tools/data-pack.ts pack   [minMB=90]   gzip every file larger than minMB under source-data/ and database/ (original removed)
//   tsx src/tools/data-pack.ts unpack               gunzip every *.gz under source-data/ and database/ (original restored, .gz removed)
//   tsx src/tools/data-pack.ts install              unpack, then copy database/app.sqlite to data/app.sqlite
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";

const ROOT = join(import.meta.dirname, "..", "..");
const DIRS = ["source-data", "database"].map((d) => join(ROOT, d));

function* walk(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

async function pack(minMB: number) {
  for (const d of DIRS) for (const f of walk(d)) {
    if (f.endsWith(".gz") || statSync(f).size < minMB * 1024 * 1024) continue;
    await pipeline(createReadStream(f), createGzip({ level: 9 }), createWriteStream(`${f}.gz`));
    unlinkSync(f);
    console.log(`packed   ${f}  ->  ${(statSync(`${f}.gz`).size / 1048576).toFixed(1)} MB`);
  }
}

async function unpack() {
  for (const d of DIRS) for (const f of walk(d)) {
    if (!f.endsWith(".gz")) continue;
    const out = f.slice(0, -3);
    await pipeline(createReadStream(f), createGunzip(), createWriteStream(out));
    unlinkSync(f);
    console.log(`unpacked ${out}`);
  }
}

const cmd = process.argv[2];
if (cmd === "pack") await pack(Number(process.argv[3] ?? 90));
else if (cmd === "unpack") await unpack();
else if (cmd === "install") {
  await unpack();
  const src = join(ROOT, "database", "app.sqlite");
  if (existsSync(src)) { mkdirSync(join(ROOT, "data"), { recursive: true }); copyFileSync(src, join(ROOT, "data", "app.sqlite")); console.log("database installed to data/app.sqlite"); }
} else { console.error("usage: tsx src/tools/data-pack.ts pack|unpack|install"); process.exit(1); }
