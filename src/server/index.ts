import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { UPLOAD_DIR, ROOT, q, tableExists } from "./db.ts";
import { SOURCES, byId } from "./sources.ts";
import { buildReport, listAuthorities, resetReportCaches } from "./report.ts";
import { qaCsv, runQa, saveQa } from "./qa.ts";
import { bulletinPdf } from "./pdf.ts";

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.static(path.join(ROOT, "public"), { setHeaders: (res) => res.setHeader("Cache-Control", "no-cache") }));

app.get("/api/authorities", (_req, res) => {
  res.json(listAuthorities().map(({ code, name, status, district }) => ({ code, name, status, district })));
});

app.get("/api/report/:code", (req, res) => {
  const code = Number(req.params.code);
  const r = Number.isFinite(code) ? buildReport(code) : null;
  if (!r) return void res.status(404).json({ error: "הרשות לא נמצאה. ודאו שקובץ הרשויות נטען בלשונית ההגדרות." });
  res.json(r);
});

// authority logo from the shared "לוגו רשויות" folder next to the app (<code>_<name>.png)
const LOGO_DIR = path.join(ROOT, "..", "לוגו רשויות");
app.get("/api/authority-names", (_req, res) => {
  res.json(tableExists("authority_names") ? q("SELECT name_he AS he, name_en AS en, name_ar AS ar, name_ru AS ru FROM authority_names") : []);
});

app.get("/api/logo/:code", (req, res) => {
  const code = String(Number(req.params.code));
  const f = fs.existsSync(LOGO_DIR) ? fs.readdirSync(LOGO_DIR).find((n) => n.startsWith(`${code}_`) && n.toLowerCase().endsWith(".png")) : undefined;
  if (!f) return void res.status(404).end();
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(LOGO_DIR, f));
});

// bulletin as a PDF file, rendered from the same HTML in headless Edge/Chrome
app.get("/api/report/:code/pdf", async (req, res) => {
  const code = Number(req.params.code);
  const a = listAuthorities().find((x) => x.code === code);
  if (!a) return void res.status(404).json({ error: "הרשות לא נמצאה." });
  try {
    const lang = ["he", "en", "ar", "ru"].includes(String(req.query.lang)) ? String(req.query.lang) : "he";
    const pdf = await bulletinPdf(PORT, code, lang);
    const name = `עלון_מגמות_${a.name.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, "_")}_${new Date().getFullYear()}${lang === "he" ? "" : "_" + lang}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="bulletin_${code}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(pdf);
  } catch (e) {
    res.status(500).json({ error: `הפקת ה־PDF נכשלה: ${e instanceof Error ? e.message : e}` });
  }
});

app.get("/api/sources", (_req, res) => {
  const status = new Map(q<{ source_id: string; filename: string; uploaded_at: string; row_count: number; detail: string }>("SELECT * FROM data_sources").map((r) => [r.source_id, r]));
  res.json(SOURCES.map(({ run: _run, ...s }) => {
    const st = status.get(s.id);
    return { ...s, loaded: !!st, filename: st?.filename ?? null, uploadedAt: st?.uploaded_at ?? null, rows: st?.row_count ?? null, detail: st?.detail ?? null };
  }));
});

// quality control: quick checks by default, ?full=1 also builds every bulletin and reconciles totals
app.get("/api/qa", (req, res) => {
  const r = runQa({ full: req.query.full === "1" });
  if (req.query.full === "1") saveQa(r);
  res.json(r);
});
app.get("/api/qa.csv", (req, res) => {
  const r = runQa({ full: req.query.full === "1" });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="qa-${r.generatedAt.slice(0, 10)}.csv"`);
  res.send(qaCsv(r));
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${Buffer.from(file.originalname, "latin1").toString("utf8").replace(/[^\p{L}\p{N}._-]/gu, "_")}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
});

app.post("/api/sources/:id", upload.single("file"), async (req, res) => {
  const src = byId(String(req.params.id));
  if (!src) return void res.status(404).json({ error: "מקור לא מוכר" });
  if (!req.file) return void res.status(400).json({ error: "לא נשלח קובץ" });
  const original = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const ext = path.extname(original).toLowerCase();
  if (!src.accept.split(",").includes(ext)) {
    fs.rmSync(req.file.path, { force: true });
    return void res.status(400).json({ error: `סוג קובץ לא נתמך (${ext}). נדרש: ${src.accept}` });
  }
  try {
    const t = Date.now();
    const r = await src.run(req.file.path, original);
    resetReportCaches();
    res.json({ ok: true, rows: r.rows, detail: r.detail ?? "", seconds: (Date.now() - t) / 1000 });
  } catch (e) {
    res.status(422).json({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    fs.rmSync(req.file.path, { force: true });
  }
});

app.listen(PORT, () => console.log(`עלון רשויות: http://localhost:${PORT}`));
