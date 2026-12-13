import fs from "node:fs";
import { parse } from "csv-parse/sync";

/** Read a CSV that may be UTF-8 (with/without BOM) or Windows-1255 (older CBS files). */
export function readCsv(file: string): { header: string[]; rows: string[][] } {
  const buf = fs.readFileSync(file);
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) text = new TextDecoder("windows-1255").decode(buf);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const recs = parse(text, { relax_column_count: true, relax_quotes: true, skip_empty_lines: true }) as string[][];
  const header = (recs[0] ?? []).map((h) => h.trim());
  return { header, rows: recs.slice(1) };
}

export const toNum = (v: string | undefined): number | null => {
  if (v === undefined || v === null) return null;
  const t = v.trim();
  if (t === "" || t.toUpperCase() === "NULL") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Find the first header index matching any pattern (case-insensitive). */
export function findHeader(header: string[], ...patterns: RegExp[]): number {
  for (const p of patterns) {
    const i = header.findIndex((h) => p.test(h));
    if (i >= 0) return i;
  }
  return -1;
}
