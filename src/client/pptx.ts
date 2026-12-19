// Export the bulletin to an editable PowerPoint deck (management / safety committee presentations),
// styled like the printed bulletin: Arial, blue palette, light-blue cards, navy KPI tiles, chapter numbers.
// Charts are native PowerPoint charts (editable); the map is embedded as an image.
// Fonts: only fonts built into Windows and macOS (Arial, Arial Black), so the deck looks the same on any computer.
import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import { mapFrameH, mapSvg, streetMapOnlySvg, zoneMapSvg } from "./bulletin.ts";
import { setChartDir } from "./charts.ts";
import { ICON, type IconName } from "./widgets.ts";
import { OWN, currentLang, ensureLang, langDir, localizeSync, type Lang } from "./i18n.ts";
import { exportFileName } from "../shared/filename.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

const C = {
  navy: "293272", teal: "00A388", red: "EE8B8B", tile: "105194", blue: "369FD9", sky: "9ACAE8", pale: "CFE6F6", card: "EBF5FD", cover: "4390CE", sub: "2F80C8",
  num: "DFECF7", muted: "6B7A90", above: "E0604E", line: "C9DCEE", white: "FFFFFF",
};
const FONT = "Arial", HEAVY = "Arial", MED = "Arial", NUMF = "Arial Black";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let LANG: Lang = "he"; // document language of the deck being built (see exportPptx)
const isRtl = () => langDir(LANG) === "rtl";
const AL = () => (isRtl() ? ("right" as const) : ("left" as const));
const rtl = (rows: any[][]) => (isRtl() ? rows.map((r) => [...r].reverse()) : rows); // PowerPoint tables run left-to-right; RTL decks list the first column on the right
const fmt = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("he-IL", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${fmt(v, d)}%`);
const LRI = "‎", PDI = "‎"; // left-to-right marks (the isolates LRI/PDI render as dashed boxes in PowerPoint)
/** Text cleanup for every string that reaches a slide: isolates -> LRM, and a right-to-left mark next to every space that touches a
 *  left-to-right number range ("האחרונות 2021–2025"), because PowerPoint drops such a space ("האחרונות2021–2025"). Invisible characters only. */
const iso = (t: string) => localizeSync(t, LANG).replace(/[⁦-⁩]/g, "‎").replace(/ ‎/g, " ‏‎").replace(/‎ /g, "‎‏ ");
/** Plain localisation (chart series names and category labels). */
const tl = (t: string) => localizeSync(t, LANG);
/** Multi-run texts: PowerPoint drops a normal space at the edge of a run when the neighbouring run is a number or has another
 *  direction ("לשנת2026", "האחרונות2021–2025"). Every space at a run boundary becomes a non-breaking space, so it always survives. */
/** Wrap a slide so EVERY text that is added to it goes through `iso` (strings and run arrays alike): new slides cannot reintroduce the glue. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const guard = (s: PptxGenJS.Slide): PptxGenJS.Slide => {
  const add = s.addText.bind(s) as (t: unknown, o?: unknown) => PptxGenJS.Slide;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  s.addText = ((t: any, o: any) => add(typeof t === "string" ? iso(t) : Array.isArray(t) ? t.map((r: any) => ({ ...r, text: iso(String(r.text)) })) : t, o)) as typeof s.addText;
  return s;
};
const nbRuns =<X extends { text: string }>(runs: X[]): X[] => runs.map((r, i) => {
  let t = r.text;
  if (i < runs.length - 1) t = t.replace(/[  ]+$/, (m) => " ".repeat(m.length));
  if (i > 0) t = t.replace(/^[  ]+/, (m) => " ".repeat(m.length));
  return { ...r, text: t };
});

async function svgToPng(svg: string, w: number, h: number, bg: string | null = "#fff"): Promise<string> {
  const blob = new Blob([svg.replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("image")); img.src = url; });
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d")!; if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); } ctx.drawImage(img, 0, 0, w, h);
    return cv.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}
type Img = { data: string; w: number; h: number } | null;
async function asset(url: string): Promise<Img> {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const b = await r.blob();
    const data = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(b); });
    const img = new Image(); await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(); img.src = data; });
    return { data, w: img.naturalWidth, h: img.naturalHeight };
  } catch { return null; }
}
/** Place an image inside a box, keeping its proportions. */
function fit(s: PptxGenJS.Slide, a: Img, x: number, y: number, w: number, h: number, align: "center" | "right" | "left" = "center") {
  if (!a) return;
  const sc = Math.min(w / a.w, h / a.h), iw = a.w * sc, ih = a.h * sc;
  const ix = align === "center" ? x + (w - iw) / 2 : align === "right" ? x + w - iw : x;
  s.addImage({ data: a.data, x: ix, y: y + (h - ih) / 2, w: iw, h: ih });
}

const BULB = `<svg viewBox="0 0 24 24" fill="none" stroke="#105194" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>`;
const WAVE = `<svg viewBox="0 0 1333 240" preserveAspectRatio="none"><path d="M0,120 C180,30 360,40 560,110 S960,230 1160,140 S1300,70 1333,80 L1333,240 L0,240 Z" fill="#fff"/></svg>`;

export async function exportPptx(r0: R): Promise<void> {
  LANG = currentLang();
  await ensureLang(LANG);
  // The authority's own name is translated as a name (Rehovot, Azor, Sderot...), never as the ordinary word it also is (streets, area, boulevards).
  const r: R = LANG === "he" ? r0 : { ...r0, meta: { ...r0.meta, name: localizeSync(`${OWN}${r0.meta.name}${OWN}`, LANG) } };
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  p.rtlMode = isRtl();
  p.title = `עלון מגמות בבטיחות בדרכים · ${r.meta.name}`;
  const y0 = r.meta.years[0], y1 = r.meta.years[r.meta.years.length - 1];
  const years = `${LRI}${y0} - ${y1}${PDI}`; // "2021 - 2025": spaces around a plain hyphen, never an en/em dash
  const T = { fontFace: FONT, rtlMode: isRtl(), lang: ({ he: "he-IL", en: "en-US", ar: "ar-SA", ru: "ru-RU" } as const)[LANG], align: AL(), color: C.navy, margin: 0 };

  const [bg, emblem, mot, ralbad, logo, bulb, wave] = await Promise.all([
    asset("assets/page-bg.jpg"), asset("assets/emblem.png"), asset("assets/mot.png"), asset("assets/ralbad.png"), asset(`/api/logo/${r.meta.code}`),
    svgToPng(BULB, 96, 96, null).then((d): Img => ({ data: d, w: 96, h: 96 })).catch(() => null),
    svgToPng(WAVE, 1333, 240, null).then((d): Img => ({ data: d, w: 1333, h: 240 })).catch(() => null),
  ]);

  // Line icons of the bulletin (src/client/widgets.ts) rendered once as PNG in the tile blue.
  const icons: Partial<Record<IconName, Img>> = {};
  await Promise.all((Object.keys(ICON) as IconName[]).map(async (k) => {
    try { icons[k] = { data: await svgToPng(ICON[k].replace("<svg ", '<svg color="#105194" '), 96, 96, null), w: 96, h: 96 }; } catch { icons[k] = null; }
  }));

  let chapter = 0;
  const slide = (title: string, sub = "") => {
    const s = guard(p.addSlide());
    s.background = { color: C.white };
    if (bg) s.addImage({ data: bg.data, x: 0, y: 0, w: 4.65, h: 7.5, transparency: 20 });
    chapter++;
    s.addText(String(chapter).padStart(2, "0"), { ...T, fontFace: NUMF, x: 11.25, y: 0.12, w: 1.75, h: 1.15, fontSize: 70, color: C.num, valign: "middle" });
    s.addText(iso(title), { ...T, fontFace: HEAVY, bold: true, x: 2.2, y: 0.28, w: 8.95, h: 0.62, fontSize: 30, valign: "middle" });
    if (sub) s.addText(iso(sub), { ...T, fontFace: MED, x: 2.2, y: 0.9, w: 8.95, h: 0.34, fontSize: 13, color: C.sub, valign: "middle" });
    fit(s, logo, 0.35, 0.25, 1.6, 0.85, "left");
    return s;
  };
  const card = (s: PptxGenJS.Slide, x: number, y: number, w: number, h: number, title?: string, fill = C.card) => {
    s.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.12 });
    if (title) s.addText(iso(title), { ...T, bold: true, x: x + 0.2, y: y + 0.12, w: w - 0.4, h: 0.34, fontSize: 13 });
  };
  // KPI cards as in the printed bulletin: a round icon on the right, the number and caption beside it; the first card is dark.
  const kpis = (s: PptxGenJS.Slide, items: ([string, string] | [string, string, IconName])[], y = 1.45, h = 1.15) => {
    const gap = 0.15, w = (12.6 - gap * (items.length - 1)) / items.length;
    const defIcons: IconName[] = ["crash", "car", "chart", "pin", "moon"];
    items.forEach((it, i) => {
      const [v, l] = it, icon = (it[2] ?? defIcons[i % defIcons.length]) as IconName;
      const x = 12.95 - (i + 1) * w - i * gap, dark = i === 0, d = Math.min(0.62, h - 0.3);
      card(s, x, y, w, h, undefined, dark ? C.tile : C.card);
      s.addShape(p.ShapeType.ellipse, { x: x + w - d - 0.16, y: y + (h - d) / 2, w: d, h: d, fill: { color: dark ? C.white : C.pale }, line: { color: dark ? C.white : C.pale } });
      fit(s, icons[icon] ?? null, x + w - d - 0.16 + d * 0.2, y + (h - d) / 2 + d * 0.2, d * 0.6, d * 0.6);
      const tw = w - d - 0.4;
      s.addText(v, { ...T, fontFace: NUMF, align: AL(), x: x + 0.1, y: y + 0.08, w: tw, h: h * 0.5, fontSize: h < 1.1 ? 22 : 24, color: dark ? C.white : C.navy, valign: "middle", fit: "shrink" });
      s.addText(iso(l), { ...T, fontFace: MED, align: AL(), lineSpacingMultiple: 1.05, x: x + 0.1, y: y + h * 0.52, w: tw, h: h * 0.44, fontSize: 10, color: dark ? C.white : C.navy, valign: "top" });
    });
  };
  const insight = (s: PptxGenJS.Slide, text: string, y: number, h = 0.8, x = 0.35, w = 12.6) => {
    card(s, x, y, w, h);
    const d = Math.min(0.6, h - 0.2);
    s.addShape(p.ShapeType.ellipse, { x: x + 0.22, y: y + (h - d) / 2, w: d, h: d, fill: { color: C.white }, line: { color: C.white } });
    fit(s, bulb, x + 0.22 + d * 0.18, y + (h - d) / 2 + d * 0.18, d * 0.64, d * 0.64);
    s.addText(iso(text), { ...T, x: x + 0.3 + d + 0.2, y, w: w - d - 0.75, h, fontSize: 13, valign: "middle", lineSpacingMultiple: 1.2 });
  };
  const chartBase = {
    catAxisLabelFontFace: FONT, catAxisLabelColor: C.navy, catAxisLabelFontSize: 11, catAxisLineShow: true, catAxisLineColor: C.line,
    dataLabelFontFace: FONT, dataLabelColor: C.navy, dataLabelFontSize: 10, dataLabelFontBold: true,
    valAxisHidden: true, valGridLine: { style: "none" as const }, legendFontFace: FONT, legendColor: C.navy, legendFontSize: 11,
  };
  /** Chart on a card. Horizontal bars plot the first category at the bottom, so they are reversed to read top-down. */
  const bar = (s: PptxGenJS.Slide, labels: string[], series: { name: string; values: number[]; color: string }[], o: { x: number; y: number; w: number; h: number; title?: string; dir?: "bar" | "col"; pct?: boolean; stacked?: boolean }) => {
    card(s, o.x, o.y, o.w, o.h, o.title);
    const rev = o.dir === "bar";
    const L = rev ? [...labels].reverse() : labels;
    s.addChart(p.ChartType.bar, series.map((x) => ({ name: tl(x.name), labels: L.map(tl), values: (rev ? [...x.values].reverse() : x.values).map((v) => (Number.isFinite(v) ? v : 0)) })), {
      ...chartBase, x: o.x + 0.15, y: o.y + (o.title ? 0.5 : 0.15), w: o.w - 0.3, h: o.h - (o.title ? 0.62 : 0.3), barDir: o.dir ?? "col", barGrouping: o.stacked ? "stacked" : "clustered",
      // two series side by side: a visible gap between the two bars and smaller labels, so the values do not collide
      barGapWidthPct: o.stacked ? 50 : series.length > 1 ? 80 : 70, barOverlapPct: o.stacked ? 100 : series.length > 1 ? -60 : 0,
      ...(series.length > 1 ? { dataLabelFontSize: o.dir === "bar" ? 8 : 8.5 } : {}),
      // stacked bars carry their figures inside the (dark / saturated) segments: white text there, navy outside the bars elsewhere
      ...(o.stacked ? { dataLabelColor: C.white } : {}),
      chartColors: series.map((x) => x.color), showValue: true, dataLabelFormatCode: o.pct ? "0\"%\"" : "#,##0", showLegend: series.length > 1, legendPos: "b",
    });
  };
  const head = (cells: string[]) => cells.map((t) => ({ text: iso(t), options: { bold: true, color: C.white, fill: { color: C.tile } } }));
  const body = (rows: (string | number)[][], hl?: (ri: number, ci: number) => boolean) =>
    rows.map((row, ri) => row.map((v, ci) => ({ text: iso(String(v)), options: { fill: { color: ri % 2 ? C.card : C.white }, color: hl?.(ri, ci) ? C.above : C.navy, bold: !!hl?.(ri, ci) } })));
  const table = (s: PptxGenJS.Slide, header: string[], rows: (string | number)[][], o: { x: number; y: number; w: number; fontSize?: number; hl?: (ri: number, ci: number) => boolean }) =>
    s.addTable(rtl([head(header), ...body(rows, o.hl)]), { x: o.x, y: o.y, w: o.w, fontFace: FONT, fontSize: o.fontSize ?? 11, align: AL(), valign: "middle", border: { type: "solid", pt: 0.5, color: C.line }, autoPage: false, margin: 0.05 });
  const note = (s: PptxGenJS.Slide, text: string) => s.addText(iso(text), { ...T, lineSpacingMultiple: 1.15, x: 0.35, y: 7.08, w: 12.6, h: 0.3, fontSize: 8.5, color: C.muted });

  // ---------- cover ----------
  const cover = guard(p.addSlide());
  cover.background = { color: C.cover };
  fit(cover, wave, 0, 5.3, 13.33, 2.4);
  cover.addShape(p.ShapeType.rect, { x: 0, y: 7.0, w: 13.33, h: 0.5, fill: { color: C.white }, line: { color: C.white } });
  fit(cover, emblem, 11.75, 0.4, 1.15, 1.25, "right");
  if (logo) { cover.addShape(p.ShapeType.roundRect, { x: 0.45, y: 0.4, w: 2.4, h: 1.35, fill: { color: C.white }, line: { color: C.white }, rectRadius: 0.15 }); fit(cover, logo, 0.55, 0.47, 2.2, 1.2); }
  cover.addShape(p.ShapeType.line, { x: 7.9, y: 1.75, w: 5.0, h: 0, line: { color: C.white, width: 1.25 } });
  cover.addText(nbRuns([
    { text: "עיקרי מגמות", options: { breakLine: true } }, { text: "בבטיחות בדרכים", options: { breakLine: true } },
    { text: `${LANG === "he" ? "ב" : ""}${r.meta.name}`, options: { fontSize: 50, breakLine: true } },
    { text: "לשנת ", options: { fontSize: 40 } }, { text: String(new Date(r.meta.generatedAt).getFullYear()), options: { fontSize: 50, color: C.num } },
  ]), { ...T, fontFace: HEAVY, bold: true, x: 4.4, y: 1.9, w: 8.5, h: 3.0, fontSize: 38, color: C.white, valign: "top", paraSpaceAfter: 2 });
  cover.addShape(p.ShapeType.line, { x: 7.9, y: 5.0, w: 5.0, h: 0, line: { color: C.white, width: 1.25 } });
  // Two boxes instead of one mixed-direction line (PowerPoint swallows the space next to a number range and un-mirrors brackets):
  // the Hebrew sentence is right-aligned exactly like the title lines, and the years sit in their own box to its left, a fixed gap
  // away from the measured width of the sentence.
  const basis = "מבוסס על נתוני חמש השנים האחרונות";
  const ruler = document.createElement("canvas").getContext("2d")!;
  ruler.font = `${(16 * 96) / 72}px Arial`;
  const basisW = ruler.measureText(basis).width / 96; // inches at 16 pt
  cover.addText(basis, { ...T, fontFace: MED, x: 4.4, y: 5.1, w: 8.5, h: 0.45, fontSize: 16, color: C.white });
  // gap: PowerPoint lays the sentence out about 0.14 in short of the box edge, so the nominal gap is generous (0.45 in)
  cover.addText(`${y0} - ${y1}`, { ...T, fontFace: MED, rtlMode: false, align: AL(), x: 12.9 - basisW - 0.45 - 2.2, y: 5.1, w: 2.2, h: 0.45, fontSize: 16, color: C.white });
  fit(cover, ralbad, 0.6, 6.0, 2.8, 1.1, "left");
  fit(cover, mot, 3.7, 6.0, 2.8, 1.1, "left");

  // ---------- chapters ----------
  const a = r.accidents;
  if (a && !a.missing) {
    const s = slide("תאונות דרכים", `${r.meta.name} · ${r.scopeLabel}`);
    const last = a.lastYear;
    kpis(s, [[fmt(last.fatal), `תאונות קטלניות ב־${last.year} (נהרגו ${fmt(last.killed)})`, "crash"], [fmt(last.severe), `תאונות קשות ב־${last.year}`, "car"], [fmt(last.fatal + last.severe), `קטלניות וקשות ב־${last.year}`, "crash"], [pct(a.junction.sharePct), "מהקטלניות והקשות בצמתים", "junction"], [pct(a.darkPct), "בשעות החשכה", "moon"]]);
    bar(s, a.years.map(String), [{ name: "קשות", values: a.byYear.map((x: R) => x.severe), color: C.blue }, { name: "קטלניות", values: a.byYear.map((x: R) => x.fatal), color: C.red }], { x: 5.15, y: 2.8, w: 7.8, h: 3.25, title: "תאונות קטלניות וקשות לפי שנה", stacked: true });
    const jt = a.junctionTypes;
    if (jt) bar(s, ["מרומזר", "מעגל תנועה", "לא מרומזר"], [{ name: r.meta.name, values: [jt.authority.pct.signal, jt.authority.pct.roundabout, jt.authority.pct.other], color: C.blue },
      { name: "ארצי", values: [jt.national.pct.signal, jt.national.pct.roundabout, jt.national.pct.other], color: C.navy }], { x: 0.35, y: 2.8, w: 4.65, h: 3.25, title: "קטלניות וקשות בצמתים, לפי סוג", dir: "bar", pct: true });
    else { // split of the fatal / severe accidents between the street and junctions (the "split cards" of the bulletin)
      const jj = a.junction, tot = (x: R) => x.at + x.notAt || 1;
      bar(s, ["קטלניות", "קשות"], [{ name: "לא בצומת", values: [jj.fatal.notAt / tot(jj.fatal) * 100, jj.severe.notAt / tot(jj.severe) * 100].map((v) => Math.round(v)), color: C.tile },
        { name: "בצומת", values: [jj.fatal.at / tot(jj.fatal) * 100, jj.severe.at / tot(jj.severe) * 100].map((v) => Math.round(v)), color: C.sky }], { x: 0.35, y: 2.8, w: 4.65, h: 3.25, title: "לאורך הרחוב או בצמתים", pct: true });
    }
    insight(s, `בשנת ${last.year} אירעו ${last.fatal} תאונות קטלניות ו־${last.severe} תאונות קשות. ${pct(a.junction.sharePct)} מהתאונות הקטלניות והקשות התרחשו בצמתים (${pct(a.junction.nationalSharePct)} ארצי).`, 6.2, 0.78);
  }
  const c = r.casualties;
  if (c && !c.missing) {
    const s = slide("נפגעים", `${r.meta.name} · ${r.scopeLabel}`);
    kpis(s, [[fmt(c.last.killed), `הרוגים ב־${y1}`, "medical"], [fmt(c.last.severeInjured), `פצועים קשה ב־${y1}`, "wheelchair"], [fmt(c.totals.killed), `הרוגים ב־${r.meta.years.length} שנים`, "medical"], [fmt(c.avgRate, 2), "הרוגים ופצועים קשה ל־10,000 תושבים בשנה", "people"],
      [c.vsNationalPct === null ? "—" : `${c.vsNationalPct >= 0 ? "+" : ""}${fmt(c.vsNationalPct)}%`, "מול השיעור הארצי", "chart"]]);
    bar(s, r.meta.years.map(String), [{ name: "פצועים קשה", values: c.byYear.map((x: R) => x.severeInjured), color: C.blue }, { name: "הרוגים", values: c.byYear.map((x: R) => x.killed), color: C.red }], { x: 6.75, y: 2.8, w: 6.2, h: 3.25, title: "הרוגים ופצועים קשה לפי שנה", stacked: true });
    card(s, 0.35, 2.8, 6.25, 3.25, "הרוגים ופצועים קשה ל־10,000 תושבים");
    s.addChart(p.ChartType.line, [{ name: r.meta.name, labels: r.meta.years.map(String), values: c.rate.map((x: R) => x.authority ?? 0) }, { name: tl("ארצי"), labels: r.meta.years.map(String), values: c.rate.map((x: R) => x.national ?? 0) }],
      { ...chartBase, x: 0.5, y: 3.3, w: 5.95, h: 2.65, chartColors: [C.blue, C.teal], showValue: true, dataLabelFormatCode: "0.00", showLegend: true, legendPos: "b", lineDataSymbolSize: 8, lineSize: 3 });
    insight(s, `בממוצע נהרגו או נפצעו קשה ${fmt(c.avgRate, 2)} בני אדם ל־10,000 תושבים בשנה${c.vsNationalPct !== null ? ` – ${c.vsNationalPct >= 0 ? "גבוה" : "נמוך"} בכ־${fmt(Math.abs(c.vsNationalPct))}% מהשיעור הארצי (${fmt(c.nationalAvgRate, 2)})` : ""}.`, 6.2, 0.78);
  }
  if (r.map && !r.map.missing) {
    const s = slide("מפת הרשות", "תאונות קטלניות וקשות וצמתים מובילים");
    card(s, 0.35, 1.45, 12.6, 5.55);
    const sm = r.smap && !r.smap.missing && r.smap.base ? r.smap : null;
    const w = 1600, h = Math.round(((sm ? sm.h : mapFrameH(r.map)) / 1000) * w);
    try {
      // the map is built in Hebrew: translate its texts and mirror it for LTR decks
      setChartDir(langDir(LANG));
      const png = await svgToPng(localizeSync(sm ? streetMapOnlySvg(r) : mapSvg(r, "points"), LANG), w, h, "#ffffff");
      if (sm) {
        // street map on one side, the key (street classes, accident dots, leading junctions by name) as text on the other
        const mapRight = isRtl(), jn = (r.hotspots?.junctions?.top ?? []) as R[], listed = (sm.junctions as R[]).slice(0, 10).filter((j: R) => jn[j.rank - 1]);
        fit(s, { data: png, w, h }, mapRight ? 6.9 : 0.5, 1.55, 5.9, 5.35, mapRight ? "right" : "left");
        const kx = mapRight ? 0.5 : 6.9;
        s.addText([
          { text: "מקרא", options: { bold: true, fontSize: 14, breakLine: true } },
          { text: "רחוב ראשי · רחוב משני · כבישים סביב העיר (באפור)", options: { fontSize: 11, color: C.muted, breakLine: true } },
          { text: "נקודה = תאונה קטלנית או קשה; צבע לפי מספר התאונות באותו מקום (ירוק 1, צהוב 2–4, אדום 5+)", options: { fontSize: 11, color: C.muted, breakLine: true } },
          { text: " ", options: { fontSize: 6, breakLine: true } },
          { text: "צמתים מובילים", options: { bold: true, fontSize: 13, breakLine: true } },
          ...listed.map((j: R) => ({ text: `${j.rank}.  ${String(jn[j.rank - 1].name)}`, options: { fontSize: 11, breakLine: true } })),
        ], { ...T, x: kx, y: 1.75, w: 5.9, h: 4.9, valign: "top", paraSpaceAfter: 4 });
      } else fit(s, { data: png, w, h }, 0.5, 1.6, 12.3, 5.25);
    } catch { s.addText("לא ניתן היה להמיר את המפה לתמונה.", { ...T, x: 0.4, y: 3, w: 12.5, h: 0.5, fontSize: 14 }); }
    // big cities: close-ups of the traffic zones with the most fatal and severe accidents
    for (const z of (r.smap?.sectors?.list ?? []) as R[]) {
      const zs = slide("מפות אזורי תנועה", `אזור תנועה ${String(z.name).replace(/^[^:]*:\s*/, "")} · ${z.fs} תאונות קטלניות וקשות באזור`);
      card(zs, 0.35, 1.45, 12.6, 5.55);
      try {
        setChartDir(langDir(LANG));
        const zw = 1600, zh = Math.round((z.h / 1000) * zw);
        fit(zs, { data: await svgToPng(localizeSync(zoneMapSvg(r, z), LANG), zw, zh, "#ffffff"), w: zw, h: zh }, 0.5, 1.6, 12.3, 5.3);
      } catch { zs.addText("לא ניתן היה להמיר את המפה לתמונה.", { ...T, x: 0.4, y: 3, w: 12.5, h: 0.5, fontSize: 14 }); }
    }
  }
  const h = r.hotspots;
  if (h && !h.missing) {
    const s = slide("מוקדי תאונות", `${r.meta.name} · 10 המוקדים המובילים · הרשימה המלאה ברלב״ד`);
    if (h.regional) {
      card(s, 6.75, 1.45, 6.2, 5.5, "דרכים בין־עירוניות מובילות");
      table(s, ["#", "כביש", "קטלניות וקשות", "מהן קטלניות"], h.roads.roads.map((x: R) => [x.rank, `כביש ${x.road}`, x.fsAccidents, x.fatal]), { x: 6.9, y: 1.95, w: 5.9 });
      if (h.roads.junctions.length) { card(s, 0.35, 1.45, 6.25, 5.5, "צמתים בין־עירוניים מובילים"); table(s, ["#", "צומת", "קטלניות וקשות"], h.roads.junctions.map((x: R) => [x.rank, x.name, x.fatalSevere]), { x: 0.5, y: 1.95, w: 5.95 }); }
    } else {
      const per = h.streets.rankedBy === "per1000m";
      card(s, 6.75, 1.45, 6.2, 5.5, "רחובות מובילים – קטלניות וקשות לאורך הרחוב");
      table(s, ["#", "רחוב", "תאונות", per ? "ל־1,000 מ׳" : "%", "מהירות"], h.streets.top.map((x: R) => [x.rank, x.name, x.count, per ? fmt(x.per1000m, 1) : pct(x.pct), x.speed ? `${x.speed}` : "—"]), { x: 6.9, y: 1.95, w: 5.9, fontSize: 10.5 });
      card(s, 0.35, 1.45, 6.25, 5.5, "צמתים מובילים – תאונות קטלניות וקשות");
      table(s, ["#", "צומת", "סוג", "קטלניות וקשות"], h.junctions.top.map((x: R) => [x.rank, x.name, x.type ?? "—", x.fatalSevere]), { x: 0.5, y: 1.95, w: 5.95, fontSize: 10.5 });
    }
  }
  if (r.matrix) {
    const s = slide("מטריצת יישובים", `${r.meta.name} · יישובי המועצה לפי היקף ושיעור התאונות`);
    const rows = r.matrix.rows.slice(0, 14).map((x: R) => [x.name, fmt(x.pop), x.fsAccidents, fmt(x.injPer1000, 2), x.priority]);
    card(s, 0.35, 1.45, 12.6, 5.55);
    table(s, ["יישוב", "תושבים", "קטלניות וקשות", "קטלניות וקשות ל־1,000 בשנה", "עדיפות"], rows, { x: 0.5, y: 1.6, w: 12.3, fontSize: 10.5, hl: (ri, ci) => ci === 4 && rows[ri]![4] === "גבוהה" });
  }
  const pd = r.pedestrians;
  if (pd && !pd.missing) {
    const s = slide("הולכי רגל", `${r.meta.name} · תאונות קטלניות וקשות`);
    const last = pd.byYear[pd.byYear.length - 1];
    kpis(s, [[fmt(last.killed), `הרוגים ב־${last.year}`, "ped"], [fmt(pd.accidents), "תאונות פגיעה בהולך רגל", "crash"], [pct(pd.sharePct), "מהתאונות הקטלניות והקשות", "chart"], [pct(pd.nationalSharePct), "ארצי", "chart"], [pct(pd.dayNight.nightPct), "בלילה", "moon"]]);    const loc = pd.location.rows.filter((x: R) => (x.a ?? 0) > 0).sort((x: R, y: R) => (y.a ?? 0) - (x.a ?? 0));
    bar(s, pd.byYear.map((x: R) => String(x.year)), [{ name: "הרוגים", values: pd.byYear.map((x: R) => x.killed), color: C.red }, { name: "פצועים קשה", values: pd.byYear.map((x: R) => x.severe), color: C.blue }], { x: 7.35, y: 2.8, w: 5.6, h: 4.2, title: "הרוגים ופצועים קשה בפגיעה בהולכי רגל" });
    bar(s, loc.map((x: R) => x.label), [{ name: r.meta.name, values: loc.map((x: R) => x.a ?? 0), color: C.blue }, { name: "ארצי", values: loc.map((x: R) => x.b ?? 0), color: C.navy }], { x: 0.35, y: 2.8, w: 6.85, h: 4.2, title: "מיקום ההיפגעות", dir: "bar", pct: true });
  }
  // ---------- Superfile (person level): road users, pedestrians in depth, drivers and time ----------
  const sf = r.sf;
  if (sf && sf.authority.ksi >= 5) {
    const A = sf.authority, N = sf.national, nm = r.meta.name;
    const sh = (c: number, t: number) => (t > 0 ? (c / t) * 100 : 0);
    const round1 = (v: number) => Math.round(v * 10) / 10;
    const natName = r.regional ? "כלל הדרכים" : "דרכים עירוניות";
    const src = `מקור: נתוני הרלב״ד – כל המעורבים בתאונות בדרכים עירוניות, ${years}. הרוגים ופצועים קשה לפי חומרת הפגיעה של המעורב.`;
    const vul = (x: R) => ["ped", "moto", "micro", "bike"].reduce((t, k) => t + x.users.find((u: R) => u.key === k).total, 0);

    // 1 · road users
    {
      const s = slide("משתמשי דרך נפגעים", `${nm} · נפגעים חמור לפי סוג משתמש דרך, קבוצת גיל, מגדר וחברה`);
      const vA = sh(vul(A), A.ksi), vN = sh(vul(N), N.ksi);
      kpis(s, [[fmt(A.ksi), `הרוגים ופצועים קשה ${years}`], [fmt(A.killed), "מהם הרוגים"], [pct(vA), "משתמשי דרך פגיעים (הולכי רגל, דו־גלגלי)"], [pct(vN), natName]]);
      const rows = A.users.map((u: R, i: number) => ({ label: u.label, a: sh(u.total, A.ksi), b: sh(N.users[i].total, N.ksi), cnt: u.total }))
        .filter((x: R) => x.cnt > 0 || x.b >= 2).sort((x: R, y: R) => y.a - x.a);
      bar(s, rows.map((x: R) => x.label), [{ name: nm, values: rows.map((x: R) => round1(x.a)), color: C.blue }, { name: "ארצי", values: rows.map((x: R) => round1(x.b)), color: C.navy }],
        { x: 6.75, y: 2.8, w: 6.2, h: 3.3, title: "לפי סוג משתמש דרך (%)", dir: "bar", pct: true });
      bar(s, A.ages.labels, [{ name: nm, values: A.ages.counts.map((c: number) => round1(sh(c, A.ages.known))), color: C.blue }, { name: "ארצי", values: N.ages.counts.map((c: number) => round1(sh(c, N.ages.known))), color: C.navy }],
        { x: 0.35, y: 2.8, w: 6.25, h: 3.3, title: `גיל (${A.ages.known} שגילם ידוע, %)`, pct: true });
      const g = A.gender, gn = N.gender, rs = A.residents;
      const resKnown = rs ? rs.resident + rs.outside : 0;
      insight(s, `${fmt(sh(g.male, g.male + g.female), 0)}% מהנפגעים הקשים גברים (${fmt(sh(gn.male, gn.male + gn.female), 0)}% ארצי).${resKnown ? ` ${fmt(sh(rs.resident, resKnown), 0)}% הם תושבי הרשות; ${fmt(A.residentsAway.total)} מתושבי הרשות נפגעו קשה מחוץ לרשות.` : ""}`, 6.25, 0.72);
      note(s, src);
    }

    // 2 · pedestrians in depth + hitter matrix
    if (A.ped.total) {
      const P = A.ped, PN = N.ped;
      const s = slide("הולכי רגל – מי נפגע, היכן ובמעורבות מי", `${nm} · הרוגים ופצועים קשה · ${years}`);
      const ped = A.users.find((u: R) => u.key === "ped"), pedN = N.users.find((u: R) => u.key === "ped");
      kpis(s, [[fmt(P.total), "הולכי רגל שנהרגו או נפצעו קשה"], [fmt(P.killed), "מהם הרוגים"], [pct(sh(ped.total, A.ksi)), "מכלל הנפגעים הקשים"], [pct(sh(pedN.total, N.ksi)), natName]], 1.4, 1.0);
      bar(s, P.ages.labels, [{ name: nm, values: P.ages.counts.map((c: number) => round1(sh(c, P.ages.known))), color: C.blue }, { name: "ארצי", values: PN.ages.counts.map((c: number) => round1(sh(c, PN.ages.known))), color: C.navy }],
        { x: 6.75, y: 2.5, w: 6.2, h: 2.3, title: `גיל (${P.ages.known} שגילם ידוע, %)`, pct: true });
      bar(s, P.place.labels, [{ name: nm, values: P.place.counts.map((c: number) => round1(sh(c, P.place.known))), color: C.blue }, { name: "ארצי", values: PN.place.counts.map((c: number) => round1(sh(c, PN.place.known))), color: C.navy }],
        { x: 0.35, y: 2.5, w: 6.25, h: 2.3, title: `מקום החצייה (${P.place.known} שהמקום ידוע, %)`, dir: "bar", pct: true });
      const V = sf.victims, H = sf.hitters, M: number[][] = A.matrix;
      const rowTot = M.map((row) => row.reduce((x, y) => x + y, 0));
      card(s, 0.35, 4.9, 12.6, 2.1, "מי נפגע ועל ידי מי – הרוגים ופצועים קשה (הצד השני = הנהג או הרוכב האחר)");
      table(s, ["הנפגע", ...H.map((h: R) => h.label), "סה״כ"], V.map((v: R, i: number) => [v.label, ...M[i]!.map((c) => (c ? c : "·")), rowTot[i]!]).filter((row: (string | number)[], i: number) => rowTot[i]), { x: 0.5, y: 5.35, w: 12.3, fontSize: 10 });
      note(s, src);
    }

    // 3 · drivers, time of day, junction control
    {
      const d = A.drivers, dn = N.drivers, t = A.time, tn = N.time, j = A.junction, jn = N.junction;
      const s = slide("נהגים, שעות ומאפייני התאונה", `${nm} · תאונות קטלניות וקשות · ${years}`);
      kpis(s, [[fmt(d.accidents), "תאונות קטלניות וקשות"], [fmt(d.young), "מהן עם נהג צעיר (עד גיל 24)"], [pct(d.youngPct), "מהתאונות"], [pct(dn.youngPct), natName], [fmt(d.newDrivers), "עם נהג חדש (פחות משנתיים)"]], 1.4, 1.0);
      const hourLabels = t.hours.map((_: number, i: number) => String(i));
      bar(s, hourLabels, [{ name: nm, values: t.hours.map((v: number) => round1(sh(v, d.accidents))), color: C.blue }, { name: "ארצי", values: tn.hours.map((v: number) => round1(sh(v, dn.accidents))), color: C.navy }],
        { x: 0.35, y: 2.5, w: 12.6, h: 2.1, title: "שעת התאונה – אחוז מהתאונות הקטלניות והקשות בכל שעה", pct: true });
      bar(s, t.weekdayLabels, [{ name: nm, values: t.weekdays.map((v: number) => round1(sh(v, d.accidents))), color: C.blue }, { name: "ארצי", values: tn.weekdays.map((v: number) => round1(sh(v, dn.accidents))), color: C.navy }],
        { x: 6.75, y: 4.7, w: 6.2, h: 2.3, title: "ימות השבוע (%)", pct: true });
      const ctrl = j.control.labels.map((l: string, i: number) => ({ l, a: sh(j.control.counts[i], j.control.known), b: sh(jn.control.counts[i], jn.control.known) })).filter((x: R) => x.a > 0 || x.b >= 2);
      bar(s, ctrl.map((x: R) => x.l), [{ name: nm, values: ctrl.map((x: R) => round1(x.a)), color: C.blue }, { name: "ארצי", values: ctrl.map((x: R) => round1(x.b)), color: C.navy }],
        { x: 0.35, y: 4.7, w: 6.25, h: 2.3, title: `בקרה בצומת (${j.control.known} שהבקרה ידועה, %)`, dir: "bar", pct: true });
      note(s, `${src} נהג צעיר וחדש לפי שדות מחושבים בקובץ.`);
    }
  }
  const pe = r.peers;
  if (pe && !pe.missing) {
    const s = slide("השוואה בין רשויות", pe.groupLabel);
    const all = [...pe.members].sort((x: R, y: R) => y.rate - x.rate);
    const meI = all.findIndex((x: R) => x.code === r.meta.code);
    const shown = all.length <= 14 ? all : all.filter((_: R, i: number) => i < 3 || i >= all.length - 3 || Math.abs(i - meI) <= 3);
    const m = [...shown].reverse(); // bar charts plot the first category at the bottom
    const labels = m.map((x: R) => tl(x.name)), me = (x: R) => x.code === r.meta.code, above = (x: R) => !me(x) && x.rate > pe.groupAvg;
    card(s, 0.35, 1.45, 12.6, 4.65, `הרוגים ופצועים קשה ל־10,000 תושבים בשנה · ממוצע הקבוצה ${fmt(pe.groupAvg, 2)}`);
    s.addChart(p.ChartType.bar, [
      { name: r.meta.name, labels, values: m.map((x: R) => (me(x) ? x.rate : 0)) },
      { name: tl("מעל ממוצע הקבוצה"), labels, values: m.map((x: R) => (above(x) ? x.rate : 0)) },
      { name: tl("מתחת לממוצע"), labels, values: m.map((x: R) => (!me(x) && !above(x) ? x.rate : 0)) }], {
      ...chartBase, x: 0.5, y: 1.95, w: 12.3, h: 4.05, barDir: "bar", barGrouping: "stacked", barGapWidthPct: 45, showValue: true, dataLabelFormatCode: "0.00;;;", dataLabelColor: C.white,
      chartColors: [C.tile, C.above, C.blue], showLegend: true, legendPos: "b",
    });
    insight(s, `${r.meta.name} במקום ${pe.rank} מתוך ${pe.rankOf} בקבוצת ההשוואה (מקום 1 = השיעור הנמוך ביותר). השיעור (${fmt(pe.value, 2)}) ${pe.pctVsGroup !== null ? `${pe.pctVsGroup >= 0 ? "גבוה" : "נמוך"} בכ־${fmt(Math.abs(pe.pctVsGroup))}% מממוצע הקבוצה.` : ""}`, 6.2, 0.78);
  }
  const k = r.ranking;
  if (k && !k.missing) {
    const s = slide("דירוג ארצי", `${r.meta.name} מול ${(r.ranking?.nationalSetSize ?? 0) > 230 ? "הרשויות המקומיות" : "עיריות ומועצות מקומיות"} · מקום 1 = השיעור הנמוך ביותר`);
    const rows = k.severity.map((x: R) => [x.label, fmt(x.value, 2), fmt(x.groupAvg, 2), `${x.groupRank ?? "—"}/${x.groupOf ?? "—"}`, `${x.nationalRank ?? "—"}/${x.nationalOf ?? "—"}`]);
    card(s, 0.35, 1.45, 12.6, 0.5 + rows.length * 0.55 + 0.3, `מדדי חומרה · ${years} · דרכים עירוניות`);
    table(s, ["מדד", r.meta.name, "ממוצע הקבוצה", "מקום בקבוצה", "מקום בארץ"], rows, { x: 0.5, y: 1.95, w: 12.3, fontSize: 13, hl: (ri, ci) => ci === 1 && k.severity[ri].value > k.severity[ri].groupAvg });
    note(s, "ערך באדום – מעל ממוצע קבוצת ההשוואה.");
  }
  if (r.recommendations?.length) {
    const s = slide("המלצות לטיפול", `${r.meta.name} · בעקבות האבחון`);
    const recs = r.recommendations.slice(0, 6), cols = 2, rowsN = Math.ceil(recs.length / cols), gw = 6.22, gh = (5.55 - (rowsN - 1) * 0.15) / rowsN;
    recs.forEach((x: R, i: number) => {
      const col = i % cols, row = Math.floor(i / cols), cx = 12.95 - (col + 1) * gw - col * 0.16, cy = 1.45 + row * (gh + 0.15);
      card(s, cx, cy, gw, gh);
      s.addShape(p.ShapeType.ellipse, { x: cx + gw - 0.55, y: cy + 0.15, w: 0.36, h: 0.36, fill: { color: C.tile }, line: { color: C.tile } });
      s.addText(String(i + 1), { ...T, align: "center", x: cx + gw - 0.55, y: cy + 0.15, w: 0.36, h: 0.36, fontSize: 12, bold: true, color: C.white, valign: "middle" });
      s.addText([{ text: x.topic, options: { bold: true, fontSize: 13, breakLine: true } }, { text: x.finding, options: { fontSize: 10.5, breakLine: true } },
        ...x.actions.slice(0, 2).map((act: string) => ({ text: `• ${act}`, options: { fontSize: 10, color: C.muted, breakLine: true } }))],
        { ...T, x: cx + 0.2, y: cy + 0.12, w: gw - 0.85, h: gh - 0.24, valign: "top", paraSpaceAfter: 2 });
    });
  }
  for (const t of r.micro?.topics ?? []) {
    const s = slide(`ניתוח עומק: ${t.label}`, `${r.meta.name} · ${fmt(t.value, 1)} ${t.unit} · ארצי ${fmt(t.national, 1)}`);
    bar(s, t.byYear.map((x: R) => String(x.year)), [{ name: "הרוגים", values: t.byYear.map((x: R) => x.killed), color: C.red }, { name: "פצועים קשה", values: t.byYear.map((x: R) => x.severe), color: C.blue }], { x: 6.75, y: 1.45, w: 6.2, h: 3.0, title: "לפי שנה" });
    bar(s, t.breakdown.map((b: R) => b.label), [{ name: "%", values: t.breakdown.map((b: R) => b.pct ?? 0), color: C.blue }], { x: 0.35, y: 1.45, w: 6.25, h: 5.55, title: "מאפייני ההיפגעות", dir: "bar", pct: true });
    if (t.topPlaces.length) { card(s, 6.75, 4.6, 6.2, 2.4, "המוקדים המובילים בנושא"); table(s, ["מוקד", "תאונות"], t.topPlaces.slice(0, 5).map((x: R) => [x.name, x.accidents]), { x: 6.9, y: 5.05, w: 5.9, fontSize: 10.5 }); }
  }

  // ---------- back slide ----------
  const end = guard(p.addSlide());
  end.background = { color: C.cover };
  const srcs = r.meta.sources.filter((x: R) => x.id !== "streets").map((x: R) => x.filename).join(" · ");
  end.addText([
    { text: "על העלון", options: { fontFace: HEAVY, bold: true, fontSize: 22, breakLine: true } },
    { text: `בעלון מוצגים עיקרי המגמות בבטיחות בדרכים ב${r.meta.name} בשנים ${years}, לצד השוואה לרשויות דומות, כדי לזהות מוקדי סיכון, לעקוב אחר שינויים ולתעדף פעולות.`, options: { fontSize: 14, breakLine: true } },
    { text: " ", options: { fontSize: 8, breakLine: true } },
    { text: "מקורות", options: { fontFace: HEAVY, bold: true, fontSize: 18, breakLine: true } },
    { text: `${r.sourceNote}.`, options: { fontSize: 12, breakLine: true } },
    { text: srcs, options: { fontSize: 10, color: C.num, breakLine: true } },
    { text: `הופק ב־${new Date(r.meta.generatedAt).toLocaleDateString("he-IL")} · הרשות הלאומית לבטיחות בדרכים, חטיבת המידע והמחקר`, options: { fontSize: 10, color: C.num } },
  ], { ...T, x: 0.8, y: 0.7, w: 11.7, h: 4.6, color: C.white, valign: "top", paraSpaceAfter: 4 });
  end.addShape(p.ShapeType.roundRect, { x: 3.9, y: 5.55, w: 5.5, h: 1.4, fill: { color: C.white }, line: { color: C.white }, rectRadius: 0.15 });
  fit(end, ralbad, 4.1, 5.7, 2.7, 1.1, "right");
  fit(end, mot, 7.0, 5.7, 2.2, 1.1, "left");

  // Native PowerPoint charts have no corner radius: every bar series gets an outline in its own colour with round joins, which rounds the corners
  // (the bars stay editable charts). Written through JSZip because pptxgenjs has no per-series outline option.
  const zip = await JSZip.loadAsync((await p.write({ outputType: "arraybuffer" })) as ArrayBuffer);
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n))) {
    let xml = await zip.file(name)!.async("string");
    if (!xml.includes("<c:barChart>")) continue;
    xml = xml.replace(/(<c:ser>[\s\S]*?<c:spPr><a:solidFill><a:srgbClr val="([0-9A-Fa-f]{6})"\/><\/a:solidFill>)(<a:effectLst\/>)/g,
      (_m, head: string, clr: string, eff: string) => `${head}<a:ln w="44450" cap="rnd"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill><a:round/></a:ln>${eff}`);
    zip.file(name, xml);
  }
  const blob = await zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob); link.download = exportFileName(r0.meta.name, LANG, "pptx");
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
