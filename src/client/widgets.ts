// Visual widgets of the Holon 2026 reference bulletin (עלון_מגמות_חולון_2026-2.pdf): icon KPI cards, donut gauge,
// 100% stacked bars, split-column cards, dark summary cards, bullet insight cards and key-value grids.
// Every helper returns an HTML/SVG string; the styling lives in public/report.css.
import { esc, fmt } from "./charts.ts";

const svg = (inner: string, sw = 1.7) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

/** Line icons (24×24). crash, car, medical and wheelchair are the exact vectors of the Holon 2026 baseline report. */
export const ICON = {
  car: svg(`<path d="M4.61 16.75C4.61 17.03 4.66 17.30 4.77 17.56M4.77 17.56C4.88 17.82 5.03 18.04 5.23 18.24M5.23 18.24C5.43 18.44 5.66 18.59 5.91 18.70M5.91 18.70C6.17 18.81 6.44 18.86 6.72 18.86M6.72 18.86C7.00 18.86 7.27 18.81 7.53 18.70M7.53 18.70C7.79 18.59 8.02 18.44 8.21 18.24M8.21 18.24C8.41 18.04 8.57 17.82 8.67 17.56M8.67 17.56C8.78 17.30 8.83 17.03 8.83 16.75M8.83 16.75C8.83 16.47 8.78 16.20 8.67 15.94M8.67 15.94C8.57 15.68 8.41 15.46 8.21 15.26M8.21 15.26C8.02 15.06 7.79 14.91 7.53 14.80M7.53 14.80C7.27 14.69 7.00 14.64 6.72 14.64M6.72 14.64C6.44 14.64 6.17 14.69 5.91 14.80M5.91 14.80C5.66 14.91 5.43 15.06 5.23 15.26M5.23 15.26C5.03 15.46 4.88 15.68 4.77 15.94M4.77 15.94C4.66 16.20 4.61 16.47 4.61 16.75M15.17 16.75C15.17 17.03 15.22 17.30 15.33 17.56M15.33 17.56C15.43 17.82 15.59 18.04 15.79 18.24M15.79 18.24C15.98 18.44 16.21 18.59 16.47 18.70M16.47 18.70C16.73 18.81 17.00 18.86 17.28 18.86M17.28 18.86C17.56 18.86 17.83 18.81 18.09 18.70M18.09 18.70C18.34 18.59 18.57 18.44 18.77 18.24M18.77 18.24C18.97 18.04 19.12 17.82 19.23 17.56M19.23 17.56C19.34 17.30 19.39 17.03 19.39 16.75M19.39 16.75C19.39 16.47 19.34 16.20 19.23 15.94M19.23 15.94C19.12 15.68 18.97 15.46 18.77 15.26M18.77 15.26C18.57 15.06 18.34 14.91 18.09 14.80M18.09 14.80C17.83 14.69 17.56 14.64 17.28 14.64M17.28 14.64C17.00 14.64 16.73 14.69 16.47 14.80M16.47 14.80C16.21 14.91 15.98 15.06 15.79 15.26M15.79 15.26C15.59 15.46 15.43 15.68 15.33 15.94M15.33 15.94C15.22 16.20 15.17 16.47 15.17 16.75M4.61 16.75L2.50 16.75M2.50 16.75L2.50 10.42M2.50 10.42L4.61 5.14M4.61 5.14L14.11 5.14M14.11 5.14L18.33 10.42M18.33 10.42L19.39 10.42M19.39 10.42C19.67 10.42 19.94 10.47 20.20 10.58M20.20 10.58C20.46 10.68 20.68 10.84 20.88 11.03M20.88 11.03C21.08 11.23 21.23 11.46 21.34 11.72M21.34 11.72C21.45 11.98 21.50 12.25 21.50 12.53M21.50 12.53L21.50 16.75M21.50 16.75L19.39 16.75M15.17 16.75L8.83 16.75M2.50 10.42L18.33 10.42M12.00 10.42L12.00 5.14"/>`, 1.9),
  crash: svg(`<path d="M8.44 17.34C8.44 17.66 8.50 17.96 8.62 18.25M8.62 18.25C8.74 18.54 8.91 18.80 9.13 19.02M9.13 19.02C9.36 19.25 9.61 19.42 9.90 19.54M9.90 19.54C10.19 19.66 10.50 19.72 10.81 19.72M10.81 19.72C11.13 19.72 11.43 19.66 11.72 19.54M11.72 19.54C12.01 19.42 12.27 19.25 12.49 19.02M12.49 19.02C12.71 18.80 12.89 18.54 13.01 18.25M13.01 18.25C13.13 17.96 13.19 17.66 13.19 17.34M13.19 17.34C13.19 17.03 13.13 16.73 13.01 16.43M13.01 16.43C12.89 16.14 12.71 15.89 12.49 15.66M12.49 15.66C12.27 15.44 12.01 15.27 11.72 15.15M11.72 15.15C11.43 15.03 11.13 14.97 10.81 14.97M10.81 14.97C10.50 14.97 10.19 15.03 9.90 15.15M9.90 15.15C9.61 15.27 9.36 15.44 9.13 15.66M9.13 15.66C8.91 15.89 8.74 16.14 8.62 16.43M8.62 16.43C8.50 16.73 8.44 17.03 8.44 17.34M7.25 4.28L12.00 10.22M12.00 10.22L13.19 10.22M13.19 10.22C13.50 10.22 13.81 10.28 14.10 10.40M14.10 10.40C14.39 10.52 14.64 10.69 14.87 10.91M14.87 10.91C15.09 11.14 15.26 11.39 15.38 11.68M15.38 11.68C15.50 11.98 15.56 12.28 15.56 12.59M15.56 12.59L15.56 17.34M15.56 17.34L13.19 17.34M8.44 17.34L2.50 17.34M2.50 10.22L12.00 10.22M4.88 10.22L4.88 4.28M7.25 4.28L2.50 4.28M19.72 15.56L21.50 17.34M19.72 7.25L21.50 5.47"/>`, 2.14),
  tomb: svg(`<path d="M6.5 21V10.5a5.5 5.5 0 0 1 11 0V21M4 21h16"/>`),
  ped: svg(`<circle cx="13" cy="4.2" r="1.8"/><path d="M12.4 8 10 13l3.2 2.4 1 5.1M12.4 8l3.4 2.4 1.9 3.1M10 13l-3.2 3.3"/>`),
  wheelchair: svg(`<path d="M2.50 16.22C2.50 16.57 2.53 16.91 2.60 17.25M2.60 17.25C2.67 17.59 2.77 17.92 2.90 18.24M2.90 18.24C3.03 18.56 3.20 18.87 3.39 19.15M3.39 19.15C3.58 19.44 3.80 19.71 4.05 19.95M4.05 19.95C4.29 20.20 4.56 20.42 4.85 20.61M4.85 20.61C5.13 20.80 5.44 20.97 5.76 21.10M5.76 21.10C6.08 21.23 6.41 21.33 6.75 21.40M6.75 21.40C7.09 21.47 7.43 21.50 7.78 21.50M7.78 21.50C8.12 21.50 8.47 21.47 8.81 21.40M8.81 21.40C9.15 21.33 9.48 21.23 9.80 21.10M9.80 21.10C10.12 20.97 10.42 20.80 10.71 20.61M10.71 20.61C11.00 20.42 11.26 20.20 11.51 19.95M11.51 19.95C11.75 19.71 11.97 19.44 12.17 19.15M12.17 19.15C12.36 18.87 12.52 18.56 12.65 18.24M12.65 18.24C12.79 17.92 12.89 17.59 12.95 17.25M12.95 17.25C13.02 16.91 13.06 16.57 13.06 16.22M13.06 16.22C13.06 15.88 13.02 15.53 12.95 15.19M12.95 15.19C12.89 14.85 12.79 14.52 12.65 14.20M12.65 14.20C12.52 13.88 12.36 13.58 12.17 13.29M12.17 13.29C11.97 13.00 11.75 12.74 11.51 12.49M11.51 12.49C11.26 12.25 11.00 12.03 10.71 11.83M10.71 11.83C10.42 11.64 10.12 11.48 9.80 11.35M9.80 11.35C9.48 11.21 9.15 11.11 8.81 11.05M8.81 11.05C8.47 10.98 8.12 10.94 7.78 10.94M7.78 10.94C7.43 10.94 7.09 10.98 6.75 11.05M6.75 11.05C6.41 11.11 6.08 11.21 5.76 11.35M5.76 11.35C5.44 11.48 5.13 11.64 4.85 11.83M4.85 11.83C4.56 12.03 4.29 12.25 4.05 12.49M4.05 12.49C3.80 12.74 3.58 13.00 3.39 13.29M3.39 13.29C3.20 13.58 3.03 13.88 2.90 14.20M2.90 14.20C2.77 14.52 2.67 14.85 2.60 15.19M2.60 15.19C2.53 15.53 2.50 15.88 2.50 16.22M17.28 19.39C17.28 19.67 17.33 19.94 17.44 20.20M17.44 20.20C17.55 20.46 17.70 20.68 17.90 20.88M17.90 20.88C18.09 21.08 18.32 21.23 18.58 21.34M18.58 21.34C18.84 21.45 19.11 21.50 19.39 21.50M19.39 21.50C19.67 21.50 19.94 21.45 20.20 21.34M20.20 21.34C20.46 21.23 20.68 21.08 20.88 20.88M20.88 20.88C21.08 20.68 21.23 20.46 21.34 20.20M21.34 20.20C21.45 19.94 21.50 19.67 21.50 19.39M21.50 19.39C21.50 19.11 21.45 18.84 21.34 18.58M21.34 18.58C21.23 18.32 21.08 18.09 20.88 17.90M20.88 17.90C20.68 17.70 20.46 17.55 20.20 17.44M20.20 17.44C19.94 17.33 19.67 17.28 19.39 17.28M19.39 17.28C19.11 17.28 18.84 17.33 18.58 17.44M18.58 17.44C18.32 17.55 18.09 17.70 17.90 17.90M17.90 17.90C17.70 18.09 17.55 18.32 17.44 18.58M17.44 18.58C17.33 18.84 17.28 19.11 17.28 19.39M19.39 17.28C19.39 16.86 19.31 16.45 19.15 16.07M19.15 16.07C18.99 15.68 18.76 15.34 18.46 15.04M18.46 15.04C18.16 14.74 17.82 14.51 17.43 14.35M17.43 14.35C17.05 14.19 16.64 14.11 16.22 14.11M16.22 14.11L12.63 14.11M2.50 2.50L3.56 2.50M3.56 2.50C3.84 2.50 4.10 2.55 4.36 2.66M4.36 2.66C4.62 2.77 4.85 2.92 5.05 3.12M5.05 3.12C5.25 3.32 5.40 3.54 5.51 3.80M5.51 3.80C5.61 4.06 5.67 4.33 5.67 4.61M5.67 4.61L5.67 10.94"/>`, 1.9),
  medical: svg(`<path d="M6.41 16.10L6.41 5.85M6.41 5.85C6.41 5.41 6.50 4.98 6.67 4.57M6.67 4.57C6.84 4.16 7.08 3.80 7.39 3.48M7.39 3.48C7.71 3.17 8.07 2.93 8.48 2.76M8.48 2.76C8.89 2.59 9.32 2.50 9.76 2.50M9.76 2.50L14.24 2.50M14.24 2.50C14.68 2.50 15.11 2.59 15.52 2.76M15.52 2.76C15.93 2.93 16.29 3.17 16.61 3.48M16.61 3.48C16.92 3.80 17.16 4.16 17.33 4.57M17.33 4.57C17.50 4.98 17.59 5.41 17.59 5.85M17.59 5.85L17.59 16.10M4.18 21.50L4.18 19.26M4.18 19.26C4.18 18.82 4.26 18.39 4.43 17.98M4.43 17.98C4.60 17.57 4.84 17.21 5.16 16.89M5.16 16.89C5.47 16.58 5.84 16.34 6.25 16.17M6.25 16.17C6.66 16.00 7.08 15.91 7.53 15.91M7.53 15.91L16.47 15.91M16.47 15.91C16.92 15.91 17.34 16.00 17.75 16.17M17.75 16.17C18.16 16.34 18.53 16.58 18.84 16.89M18.84 16.89C19.16 17.21 19.40 17.57 19.57 17.98M19.57 17.98C19.74 18.39 19.82 18.82 19.82 19.26M19.82 19.26L19.82 21.50M19.82 21.50L4.18 21.50"/>`, 2.01),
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
    const pal = palette; // every bar of a chart uses the same palette, so the legend matches all of them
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
  const leg = legend.length ? `<div class="slegend${legend.length > 6 ? " many" : ""}">${legend.map((l, i) => (used(i) ? `<span><i style="background:${palette[i]}"></i>⁦${esc(l)}⁩</span>` : "")).join("")}</div>` : "";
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

/** Chart labels are laid out in Hebrew and translated afterwards, so a translated label can be wider than its column: set it smaller
 *  (never below 55%) until it fits the width the chart reserved for it (data-mw, in chart units). */
export function fitChartLabels(root: HTMLElement): void {
  root.querySelectorAll<SVGTextElement>("svg text[data-mw]").forEach((t) => {
    const mw = Number(t.dataset.mw), base = Number(t.getAttribute("font-size"));
    if (!mw || !base) return;
    t.setAttribute("font-size", String(base));
    const w = t.getBBox().width;
    if (w > mw) t.setAttribute("font-size", String(+Math.max(base * 0.55, (base * mw) / w).toFixed(2)));
  });
}

export function fitPages(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>("section.page").forEach((p) => {
    if (p.classList.contains("cover")) return;
    const body = [...p.children].filter((k) => k.tagName !== "HEADER") as HTMLElement[];
    let z = 1;
    for (let i = 0; i < 20 && p.scrollHeight > p.clientHeight + 1; i++) {
      z = Math.round((z - 0.02) * 100) / 100;
      body.forEach((k) => { k.style.zoom = String(z); });
    }
  });
}
