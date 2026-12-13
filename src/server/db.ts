import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const DATA_DIR = path.join(ROOT, "data");
export const UPLOAD_DIR = path.join(ROOT, "uploads");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, "app.sqlite"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
db.exec(`
CREATE TABLE IF NOT EXISTS data_sources (
  source_id   TEXT PRIMARY KEY,
  filename    TEXT,
  uploaded_at TEXT,
  row_count   INTEGER,
  detail      TEXT
);`);

type Param = string | number | null;
export type Row = Record<string, string | number | bigint | null | Uint8Array>;

export const q = <T = Row>(sql: string, ...params: Param[]): T[] =>
  db.prepare(sql).all(...params) as T[];
export const q1 = <T = Row>(sql: string, ...params: Param[]): T | undefined =>
  db.prepare(sql).get(...params) as T | undefined;

export const ident = (s: string) => '"' + s.replace(/"/g, '""') + '"';

export function tableExists(name: string): boolean {
  return !!q1("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", name);
}

export function recordSource(sourceId: string, filename: string, rowCount: number, detail = "") {
  db.prepare(
    `INSERT INTO data_sources(source_id, filename, uploaded_at, row_count, detail)
     VALUES (?,?,?,?,?)
     ON CONFLICT(source_id) DO UPDATE SET filename=excluded.filename,
       uploaded_at=excluded.uploaded_at, row_count=excluded.row_count, detail=excluded.detail`,
  ).run(sourceId, filename, new Date().toISOString(), rowCount, detail);
}
