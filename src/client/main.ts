import { mapLegend, mapSvg, renderBulletin } from "./bulletin.ts";
import { fitChartLabels, fitPages, layoutBadges } from "./widgets.ts";
import { setChartDir } from "./charts.ts";
import { renderQa } from "./qa.ts";
import { exportPptx } from "./pptx.ts";
import { renderSettings } from "./settings.ts";
import { esc } from "./charts.ts";
import { LANGS, OWN, currentLang, langDir, localize, setLang, type Lang } from "./i18n.ts";
import { exportFileName } from "../shared/filename.ts";

interface Authority { code: number; name: string; status: string; district: string }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>("authority-input");
const list = $<HTMLUListElement>("authority-list");
const bulletin = $("bulletin");
const statusEl = $("status");
const pdfBtn = $<HTMLButtonElement>("pdf");
const PDF_MODE = new URLSearchParams(location.search).has("pdf");
if (PDF_MODE) document.body.classList.add("pdf");
const pptBtn = $<HTMLButtonElement>("pptx");

let authorities: Authority[] = [];
let active = -1;
let shown: Authority[] = [];
let current: Authority | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let report: any = null;

const norm = (s: string) => s.replace(/[֑-ׇ"'׳״\-־\s]/g, "").toLowerCase();

async function loadAuthorities() {
  const r = await fetch("/api/authorities");
  authorities = await r.json();
  if (!authorities.length) {
    statusEl.textContent = "אין רשויות במערכת. טענו את קובץ הרשויות המקומיות בלשונית הגדרות.";
    input.disabled = true;
  } else {
    input.disabled = false;
    statusEl.textContent = `${authorities.length} רשויות`;
  }
}

function openList(filter: string) {
  const f = norm(filter);
  shown = authorities.filter((a) => !f || norm(a.name).includes(f)).slice(0, 80);
  shown.sort((a, b) => Number(norm(b.name).startsWith(f)) - Number(norm(a.name).startsWith(f)));
  active = shown.length ? 0 : -1;
  const hl = (name: string) => {
    if (!filter.trim()) return esc(name);
    const i = name.toLowerCase().indexOf(filter.trim().toLowerCase());
    return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<mark>${esc(name.slice(i, i + filter.trim().length))}</mark>${esc(name.slice(i + filter.trim().length))}`;
  };
  list.innerHTML = shown.length
    ? shown.map((a, i) => `<li role="option" id="opt-${i}" data-i="${i}" class="${i === active ? "active" : ""}"><span>${hl(a.name)}</span><small>${esc(a.status)}</small></li>`).join("")
    : `<li role="option" aria-disabled="true">לא נמצאו רשויות</li>`;
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
const closeList = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); };
function highlight(i: number) {
  if (!shown.length) return;
  active = (i + shown.length) % shown.length;
  list.querySelectorAll("li").forEach((li, k) => li.classList.toggle("active", k === active));
  list.querySelector(`#opt-${active}`)?.scrollIntoView({ block: "nearest" });
}

/** Render the current report in the selected document language. */
async function paint() {
  const lang = currentLang();
  // Outside Hebrew the report's own authority name is wrapped in an invisible marker so that it is translated as a name even where it is
  // also an ordinary word (רחובות, אזור, שדרות...); the marker is removed by localize().
  const shown = lang === "he" ? report : { ...report, meta: { ...report.meta, name: `${OWN}${report.meta.name}${OWN}` } };
  setChartDir(langDir(lang));
  let html = await localize(renderBulletin(shown), lang);
  // chart text uses RTL isolates (U+2067) around Hebrew labels; in left-to-right languages they become LTR isolates
  if (langDir(lang) === "ltr") html = html.replace(/\u2067/g, "\u2066");
  bulletin.innerHTML = html;
  bulletin.lang = lang;
  bulletin.classList.toggle("ltr", langDir(lang) === "ltr");
  bulletin.dir = langDir(lang); // LTR reports mirror the whole layout (columns, rows, tables, alignment)
  bulletin.classList.toggle("lang-ar", lang === "ar");
  try { await document.fonts.ready; } catch { /* ignore */ }
  layoutBadges(bulletin);
  fitChartLabels(bulletin);
  fitPages(bulletin); // footnotes must stay inside the page (#35)
}
const langSel = $<HTMLSelectElement>("lang");
langSel.innerHTML = LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");
langSel.value = currentLang();
langSel.addEventListener("change", () => { setLang(langSel.value as Lang); if (report) void paint(); });

async function choose(a: Authority) {
  current = a;
  input.value = a.name;
  closeList();
  history.replaceState(null, "", `#${a.code}`);
  statusEl.textContent = "מכין עלון…";
  bulletin.innerHTML = "";
  const r = await fetch(`/api/report/${a.code}`);
  if (!r.ok) { statusEl.textContent = (await r.json()).error ?? "שגיאה"; return; }
  report = await r.json();
  await paint();
  if (PDF_MODE) {
    await Promise.all([...bulletin.querySelectorAll("img")].map((im) => (im.complete ? null : new Promise((ok) => { im.onload = im.onerror = ok; }))));
    (window as unknown as { __bulletinReady: boolean }).__bulletinReady = true;
  }
  statusEl.textContent = `${a.name} · ${a.status}${a.district ? " · מחוז " + a.district : ""}${report.meta.arabicBulletin ? " · לרשות זו מיועד עלון גם בערבית" : ""}`;
  pdfBtn.hidden = false;
  pptBtn.hidden = false;
  document.title = `עלון מגמות · ${a.name}`;
}

input.addEventListener("input", () => openList(input.value));
input.addEventListener("focus", () => { input.select(); openList(""); });
$("authority-toggle").addEventListener("click", () => (list.hidden ? (input.focus(), openList("")) : closeList()));
input.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); list.hidden ? openList(input.value) : highlight(active + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); highlight(active - 1); }
  else if (e.key === "Enter") { e.preventDefault(); const a = shown[active]; if (a) void choose(a); }
  else if (e.key === "Escape") closeList();
});
list.addEventListener("mousedown", (e) => {
  const li = (e.target as HTMLElement).closest("li[data-i]") as HTMLElement | null;
  if (li) { e.preventDefault(); void choose(shown[Number(li.dataset.i)]!); }
});
document.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest(".combo")) closeList(); });
input.addEventListener("blur", () => setTimeout(() => { closeList(); if (current) input.value = current.name; }, 120));
pdfBtn.addEventListener("click", async () => {
  if (!current) return;
  pdfBtn.disabled = true; const t = pdfBtn.textContent; pdfBtn.textContent = "מכין PDF…";
  try {
    const r = await fetch(`/api/report/${current.code}/pdf?lang=${currentLang()}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? r.statusText);
    const blob = await r.blob();
    const cd = r.headers.get("Content-Disposition") ?? "";
    const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = m ? decodeURIComponent(m[1]!) : exportFileName(current.name, currentLang(), "pdf");
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } catch (e) { alert(`הורדת ה־PDF נכשלה: ${e instanceof Error ? e.message : e}`); }
  finally { pdfBtn.disabled = false; pdfBtn.textContent = t; }
});
pptBtn.addEventListener("click", async () => {
  if (!report) return;
  pptBtn.disabled = true; const t = pptBtn.textContent; pptBtn.textContent = "מכין מצגת…";
  try { await exportPptx(report); } catch (e) { alert(`הייצוא נכשל: ${e instanceof Error ? e.message : e}`); }
  finally { pptBtn.disabled = false; pptBtn.textContent = t; }
});

// ---------- map: display modes + full-screen zoom ----------
type Mode = "points" | "heat" | "rate" | "sector" | "emp";
bulletin.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const btn = t.closest<HTMLButtonElement>(".mapmode");
  if (btn && report) {
    const mode = btn.dataset.mode as Mode;
    btn.parentElement!.querySelectorAll(".mapmode").forEach((b) => b.classList.toggle("active", b === btn));
    const holder = bulletin.querySelector<HTMLElement>(".mapholder")!;
    holder.dataset.mode = mode;
    holder.innerHTML = mapSvg(report, mode);
    bulletin.querySelector(".maplegend")!.innerHTML = mapLegend(report, mode);
    return;
  }
  if ((t.closest(".mapzoom") || t.closest(".mapholder svg")) && report) openMapModal((bulletin.querySelector<HTMLElement>(".mapholder")?.dataset.mode ?? "points") as Mode);
});

function openMapModal(mode: Mode) {
  const ov = document.createElement("div");
  ov.className = "mapmodal";
  ov.innerHTML = `<div class="mapmodal-bar"><b>${report.meta.name} · מפת הרשות</b><span class="hint">גלגלת: זום · גרירה: הזזה · לחיצה כפולה: איפוס</span><button class="secondary" data-close>סגירה ✕</button></div>
    <div class="mapmodal-body">${mapSvg(report, mode)}</div><div class="mapmodal-legend">${mapLegend(report, mode)}</div>`;
  document.body.appendChild(ov);
  const svg = ov.querySelector<SVGSVGElement>("svg")!;
  const W = Number(svg.dataset.w), H = Number(svg.dataset.h);
  let vb = { x: 0, y: 0, w: W, h: H };
  const apply = () => svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect();
    const k = ev.deltaY < 0 ? 0.8 : 1.25;
    const px = vb.x + ((ev.clientX - r.left) / r.width) * vb.w, py = vb.y + ((ev.clientY - r.top) / r.height) * vb.h;
    const nw = Math.min(W, Math.max(W / 20, vb.w * k)), nh = (nw / vb.w) * vb.h;
    vb = { x: px - ((px - vb.x) * nw) / vb.w, y: py - ((py - vb.y) * nh) / vb.h, w: nw, h: nh };
    apply();
  }, { passive: false });
  let drag: { x: number; y: number; vx: number; vy: number } | null = null;
  svg.addEventListener("pointerdown", (ev) => { drag = { x: ev.clientX, y: ev.clientY, vx: vb.x, vy: vb.y }; svg.setPointerCapture(ev.pointerId); });
  svg.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const r = svg.getBoundingClientRect();
    vb.x = drag.vx - ((ev.clientX - drag.x) / r.width) * vb.w; vb.y = drag.vy - ((ev.clientY - drag.y) / r.height) * vb.h; apply();
  });
  svg.addEventListener("pointerup", () => (drag = null));
  svg.addEventListener("dblclick", () => { vb = { x: 0, y: 0, w: W, h: H }; apply(); });
  const close = () => { ov.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  ov.querySelector("[data-close]")!.addEventListener("click", close);
}

// ---------- tabs ----------
const tabs = { report: $("tab-report"), qa: $("tab-qa"), settings: $("tab-settings") };
const views = { report: $("view-report"), qa: $("view-qa"), settings: $("view-settings") };
async function showTab(t: keyof typeof tabs) {
  (Object.keys(tabs) as (keyof typeof tabs)[]).forEach((k) => { tabs[k].classList.toggle("active", k === t); views[k].hidden = k !== t; });
  if (t === "settings") await renderSettings(views.settings, () => { void loadAuthorities(); });
  if (t === "qa") await renderQa(views.qa);
  if (t === "report" && report) { layoutBadges(bulletin); fitChartLabels(bulletin); fitPages(bulletin); } // measured only while visible
}
tabs.report.addEventListener("click", () => void showTab("report"));
tabs.qa.addEventListener("click", () => void showTab("qa"));
tabs.settings.addEventListener("click", () => void showTab("settings"));

void (async () => {
  await loadAuthorities();
  const fromHash = Number(location.hash.slice(1));
  const a = authorities.find((x) => x.code === fromHash);
  if (a) void choose(a);
  else if (!authorities.length) void showTab("settings");
})();
