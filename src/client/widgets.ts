// Visual widgets of the Holon 2026 reference bulletin (עלון_מגמות_חולון_2026-2.pdf): icon KPI cards, donut gauge,
// 100% stacked bars, split-column cards, dark summary cards, bullet insight cards and key-value grids.
// Every helper returns an HTML/SVG string; the styling lives in public/report.css.
import { esc, fmt } from "./charts.ts";

const svg = (inner: string, sw = 1.7) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

/** Line icons (24×24). */
export const ICON = {
  car: svg(`<path d="M4 15v-4l2-5h12l2 5v4M4 15h16v3H4zM7.5 18v1.5M16.5 18v1.5"/><path d="M6.5 11h11"/>`),
  crash: svg(`<path d="M3 16v-3l1.8-4h9.4l1.8 4v3M3 16h13v2.5H3z"/><path d="M4.5 13h10.5M19 4l-1.2 2.6M21.5 8l-2.7.4M17 2.5l-.2 2.6"/>`),
  ped: svg(`<circle cx="13" cy="4.2" r="1.8"/><path d="M12.4 8 10 13l3.2 2.4 1 5.1M12.4 8l3.4 2.4 1.9 3.1M10 13l-3.2 3.3"/>`),
  wheelchair: svg(`<circle cx="9.5" cy="4.5" r="1.8"/><path d="M9.5 8v5.5h5.2l2.6 4.8M7.8 11a5.2 5.2 0 1 0 6.9 7.6"/>`),
  medical: svg(`<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M12 8.5v6M9 11.5h6"/>`),
  people: svg(`<circle cx="9" cy="8" r="3"/><path d="M3.4 19a5.6 5.6 0 0 1 11.2 0M16 5.4a3 3 0 0 1 0 5.6M17.5 14a5.2 5.2 0 0 1 3.2 5"/>`),
  scooter: svg(`<circle cx="6" cy="17.5" r="2.3"/><circle cx="18" cy="17.5" r="2.3"/><path d="M8.3 17.5h6.2L12 5.5h3M16.5 5.5H19"/><path d="M5 9h3"/>`),
  moto: svg(`<circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/><path d="M9 16.5l3-6.5h4l2 6.5M12 10 10 7H8"/>`),
  truck: svg(`<path d="M2.5 6.5h10.5v10h-10.5zM13 10h4l3 3.2v3.3h-7"/><circle cx="6.5" cy="17.8" r="1.8"/><circle cx="16.8" cy="17.8" r="1.8"/>`),
  bulb: svg(`<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>`),
  pin: svg(`<path d="M12 21s6-5.6 6-11a6 6 0 0 0-12 0c0 5.4 6 11 6 11z"/><circle cx="12" cy="10" r="2.3"/>`),
  road: svg(`<path d="M8.5 3 5.5 21M15.5 3l3 18M12 4.5v3M12 10.5v3M12 16.5v3"/>`),
  chart: svg(`<rect x="4" y="12" width="4" height="8" rx=".8"/><rect x="10" y="6" width="4" height="14" rx=".8"/><rect x="16" y="14" width="4" height="6" rx=".8"/>`),
  light: svg(`<rect x="8" y="3" width="8" height="18" rx="3"/><circle cx="12" cy="8" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="16" r="1.3"/>`),
  junction: svg(`<path d="M10 3v6H4M14 3v6h6M10 21v-6H4M14 21v-6h6"/>`),
  alongRoad: svg(`<path d="M8.5 3 6.5 21M15.5 3l2 18M12 5v3M12 11v3M12 17v3"/>`),
  moon: svg(`<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>`),
} as const;
export type IconName = keyof typeof ICON;

/** KPI card with a round icon. `v` = vertical (icon on top, centred), `h` = horizontal (icon beside the text). */
export function hero(o: { icon: IconName; value: string; label: string; sub?: string; sub2?: string; dark?: boolean; layout?: "v" | "h" }): string {
  const icon = `<div class="hico">${ICON[o.icon]}</div>`;
  const txt = `<div class="htxt"><div class="hv">${o.value}</div><div class="hl">${o.label}</div>${o.sub ? `<div class="hs">${o.sub}</div>` : ""}${o.sub2 ? `<div class="hs2">${o.sub2}</div>` : ""}</div>`;
  return `<div class="hero ${o.layout ?? "v"}${o.dark ? " dark" : ""}">${icon}${txt}</div>`;
}

/** Donut gauge with the value in the middle. */
export function donut(value: number | null, size = 26, label?: string): string {
  const v = Math.max(0, Math.min(100, value ?? 0)), R = 15.9155, C = 100;
  return `<div class="donut" style="width:${size}mm;height:${size}mm"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="${R}" fill="none" stroke="#e3e9f2" stroke-width="5.2"/>
    <circle cx="20" cy="20" r="${R}" fill="none" stroke="#369fd9" stroke-width="5.2" stroke-dasharray="${(v / 100) * C} ${C}" transform="rotate(-90 20 20)"/></svg>
    <b>${label ?? `${fmt(value, 0)}%`}</b></div>`;
}

export interface Seg { v: number | null; label?: string }
/** One 100% stacked bar per row (authority vs national…); segment colours come from `palette`, one per series. */
export function stackRows(rows: { label: string; segs: Seg[]; muted?: boolean }[], palette: string[], mutedPalette: string[] = palette, legend: string[] = []): string {
  const body = rows.map((r) => {
    const pal = r.muted ? mutedPalette : palette;
    const total = r.segs.reduce((t, s) => t + (s.v ?? 0), 0) || 1;
    const shown = roundTo100(r.segs.map((s) => ((s.v ?? 0) / total) * 100)); // whole numbers that add up to exactly 100
    return `<div class="srow"><div class="slab">${esc(r.label)}</div><div class="sbar">${r.segs.map((s, i) => {
      const w = ((s.v ?? 0) / total) * 100;
      const light = i === 0 ? false : false;
      void light;
      return w > 0 ? `<span style="flex:${w.toFixed(2)} 1 0;background:${pal[i]};color:${darkText(pal[i]!) ? "#293272" : "#fff"}">${w >= 4 ? `${shown[i]}%` : ""}</span>` : "";
    }).join("")}</div></div>`;
  }).join("");
  // a category that is 0 in every bar is neither drawn nor listed in the legend (#125)
  const used = (i: number) => rows.some((r) => (r.segs[i]?.v ?? 0) > 0);
  const leg = legend.length ? `<div class="slegend">${legend.map((l, i) => (used(i) ? `<span><i style="background:${palette[i]}"></i>⁦${esc(l)}⁩</span>` : "")).join("")}</div>` : "";
  return `<div class="stack">${body}${leg}</div>`;
}
/** Largest-remainder rounding: whole numbers that keep the ratios and sum to exactly 100 (all zeros stay zeros). */
export function roundTo100(vals: number[]): number[] {
  const fl = vals.map((v) => Math.floor(v + 1e-9));
  let left = (vals.some((v) => v > 0) ? 100 : 0) - fl.reduce((a, b) => a + b, 0);
  vals.map((v, i) => ({ i, f: v - fl[i]! })).sort((p, q) => q.f - p.f).forEach(({ i }) => { if (left > 0 && vals[i]! > 0) { fl[i]!++; left--; } });
  return fl;
}
const darkText = (hex: string) => { const n = parseInt(hex.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); return l > 150; };

/** Two columns (e.g. along the street / at a junction) with the share above each column and an icon + count below. */
export function splitCols(cols: { pct: number | null; icon: IconName; label: string; count: number; dark?: boolean }[]): string {
  const max = Math.max(1, ...cols.map((c) => c.pct ?? 0));
  return `<div class="split">${cols.map((c) => `<div class="scol"><div class="sv">${c.pct === null ? "—" : `${Math.round(c.pct)}%`}</div>
    <div class="sbarv"><i style="height:${Math.max(4, ((c.pct ?? 0) / max) * 100)}%;background:${c.dark ? "#369fd9" : "#aed3ee"}"></i></div>
    <div class="sicon">${ICON[c.icon]}</div><div class="slab2">${esc(c.label)} (${c.count})</div></div>`).join("")}</div>`;
}

/** Bullet insights with a round icon and a vertical rule, as in the reference. */
export function insights(icon: IconName, items: string[]): string {
  const list = items.filter(Boolean);
  if (!list.length) return "";
  return `<div class="insights"><div class="iico">${ICON[icon]}</div><ul>${list.map((t) => `<li>${t}</li>`).join("")}</ul></div>`;
}

/** Key-value grid ("מאפיינים"): bold value, small grey caption under each item. */
export function keyvals(items: { k: string; v: string; cap?: string }[]): string {
  return `<div class="kv">${items.map((i) => `<div class="kvi"><div><span class="kk">${esc(i.k)}</span> <b>${i.v}</b></div>${i.cap ? `<div class="kvc">${i.cap}</div>` : ""}</div>`).join("")}</div>`;
}

/** Dark summary card: big number + caption (and an optional light card variant). */
export function summary(o: { title: string; value: string; sub?: string; dark?: boolean; foot?: string }): string {
  return `<div class="sumcard${o.dark ? " dark" : ""}"><div class="stt">${o.title}</div><div class="sbig">${o.value}</div>${o.sub ? `<div class="ssub">${o.sub}</div>` : ""}${o.foot ? `<div class="sfoot">${o.foot}</div>` : ""}</div>`;
}


let genderUid = 0;
/** Man / woman figure (viewBox 0 0 20 44), drawn in a pale tone and filled from the bottom up to `p` percent in `color`. */
function figure(kind: "m" | "f", p: number | null, color: string): string {
  const id = `gf${++genderUid}`;
  const shape = kind === "m"
    ? `<circle cx="10" cy="5" r="4.2"/><rect x="2.5" y="11" width="15" height="17" rx="5"/><rect x="4" y="26" width="5.2" height="17" rx="2.6"/><rect x="10.8" y="26" width="5.2" height="17" rx="2.6"/>`
    : `<circle cx="10" cy="5" r="4.2"/><path d="M10 11 L17.5 31 Q18 32 17 32 H3 Q2 32 2.5 31 Z" stroke-linejoin="round"/><rect x="5.6" y="30" width="3.4" height="13" rx="1.7"/><rect x="11" y="30" width="3.4" height="13" rx="1.7"/>`;
  const f = Math.max(0, Math.min(100, p ?? 0)) / 100;
  return `<svg viewBox="0 0 20 44" width="5.6mm" height="12.3mm" role="img" aria-hidden="true"><defs><clipPath id="${id}"><rect x="0" y="${(44 * (1 - f)).toFixed(2)}" width="20" height="${(44 * f).toFixed(2)}"/></clipPath></defs>
    <g fill="#e3e9f2">${shape}</g><g fill="${color}" clip-path="url(#${id})">${shape}</g></svg>`;
}
/** Gender infographic (#118): for each group a man and a woman figure, filled in proportion to the share, with the two percentages.
 *  `rows` carry the male share (0-100) of the group; the female share is the rest. */
export function genderInfographic(rows: { label: string; male: number | null; color: string }[], labels: { male: string; female: string }): string {
  const body = rows.map((r) => {
    const fem = r.male === null ? null : 100 - r.male;
    const cell = (k: "m" | "f", v: number | null, cap: string) => `<div class="gcell">${figure(k, v, r.color)}<div class="gtx"><b style="color:${r.color}">${v === null ? "—" : `${Math.round(v)}%`}</b><span>${esc(cap)}</span></div></div>`;
    return `<div class="grow"><div class="glab">${esc(r.label)}</div>${cell("m", r.male, labels.male)}${cell("f", fem, labels.female)}</div>`;
  }).join("");
  return `<div class="gender">${body}</div>`;
}

/** Fit-to-page: a page whose content is taller than the page (so the footnote would fall outside it) is compacted in small
 *  steps (CSS zoom of everything under the header, down to 80%) until it fits (#35). Call after the pages are in the DOM and fonts are loaded. */
/** Re-lays out the explanation and the two absolute numbers next to each change badge using the measured text widths,
 *  so they never overlap after translation (en/ru/ar text is longer or shorter than the Hebrew estimate). Call after localisation and fonts. */
export function layoutBadges(root: HTMLElement): void {
  root.querySelectorAll<SVGGElement>("g.bx").forEach((g) => {
    const x0 = Number(g.dataset.x), texts = [...g.querySelectorAll<SVGTextElement>("text")];
    const base = texts.map((t) => Number(t.getAttribute("font-size")));
    // shrink the font in steps until the row fits to the left edge of the chart
    for (const f of [1, 0.92, 0.85, 0.78, 0.7, 0.62]) {
      let x = x0;
      texts.forEach((t, i) => {
        t.setAttribute("font-size", String(+(base[i]! * f).toFixed(2)));
        t.setAttribute("x", String(x));
        x -= t.getComputedTextLength() + (i === 0 ? 14 : 10);
      });
      if (x + (texts.length > 1 ? 10 : 14) >= 6) break;
    }
  });
}

export function fitPages(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>("section.page").forEach((p) => {
    if (p.classList.contains("cover")) return;
    const body = [...p.children].filter((k) => k.tagName !== "HEADER") as HTMLElement[];
    let z = 1;
    for (let i = 0; i < 10 && p.scrollHeight > p.clientHeight + 1; i++) {
      z = Math.round((z - 0.02) * 100) / 100;
      body.forEach((k) => { k.style.zoom = String(z); });
    }
  });
}
