// Tiny dependency-free SVG chart helpers. All return markup strings; text is RTL-safe.
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const fmt = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("he-IL", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${fmt(v, d)}%`);

// Wider palette (feedback: "mostly shades of blue"): authority = blue, comparison = teal, severity = red/orange,
// categorical series cycle through PALETTE.
export const COLORS = {
  primary: "#369fd9", accent: "#105194", nat: "#293272", mark: "#f08a1c", fatal: "#105194", severe: "#369fd9", light: "#cfe6f6",
  grid: "#c9dcee", ink: "#293272", avg: "#293272", above: "#e0604e",
};
export const PALETTE = ["#369fd9", "#105194", "#9acae8", "#293272", "#5fb3e6", "#1d6fb8", "#cfe6f6", "#7f8fb3"];

interface BarOpts { width?: number; height?: number; unit?: string; decimals?: number }

/** Vertical bars per category, optional second series drawn as markers (e.g. national). */
export function columnChart(labels: string[], values: (number | null)[], marks?: (number | null)[], o: BarOpts = {}): string {
  const W = o.width ?? 360, H = o.height ?? 190, pl = 8, pr = 8, pt = 22, pb = 26;
  // Whole numbers by default. Bars and comparison lines are drawn from the ROUNDED value, so two bars that show the same
  // label (17.8% and 18.3% -> "18%") also have the same height.
  const dec = o.decimals ?? 0;
  const rd = (v: number) => Number(v.toFixed(dec));
  const all = [...values, ...(marks ?? [])].filter((v): v is number => v !== null).map(rd);
  const max = Math.max(1, ...all) * 1.12;
  const bw = (W - pl - pr) / labels.length;
  const y = (v: number) => pt + (H - pt - pb) * (1 - rd(v) / max);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  s += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}"/>`;
  let top = ""; // value labels are drawn last, so they sit in front of the comparison lines (with a halo to stay legible)
  labels.forEach((l, i) => {
    const x = pl + i * bw, v = values[i];
    if (v !== null && v !== undefined) {
      s += `<rect x="${x + bw * 0.2}" y="${y(v)}" width="${bw * 0.6}" height="${Math.max(0, y(0) - y(v))}" rx="3" fill="${COLORS.primary}"/>`;
      top += `<text x="${x + bw / 2}" y="${y(v) - 5}" text-anchor="middle" font-size="14.3" font-weight="700" fill="${COLORS.ink}" stroke="#ebf5fd" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${fmt(v, dec)}${o.unit ?? ""}</text>`;
    }
    const m = marks?.[i];
    if (m !== null && m !== undefined) s += `<line x1="${x + bw * 0.1}" x2="${x + bw * 0.9}" y1="${y(m)}" y2="${y(m)}" stroke="${COLORS.mark}" stroke-width="3" stroke-linecap="round"/>`;
    s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="13.7" fill="#293272">${esc(l)}</text>`;
  });
  return s + top + "</svg>";
}

/** Side-by-side columns per category (e.g. fatal vs severe per year), each series labelled separately. */
export function groupedColumns(labels: (string | number)[], series: { name: string; color: string; values: number[] }[], o: BarOpts = {}): string {
  const W = o.width ?? 360, H = o.height ?? 210, pl = 6, pr = 6, pt = 22, pb = 26;
  const max = Math.max(1, ...series.flatMap((s) => s.values)) * 1.15;
  const gw = (W - pl - pr) / labels.length, bw = (gw * 0.78) / series.length;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  s += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}"/>`;
  labels.forEach((l, i) => {
    const gx = pl + i * gw + gw * 0.11;
    series.forEach((ser, k) => {
      const v = ser.values[i] ?? 0, x = gx + k * bw;
      s += `<rect x="${x + 1}" y="${y(v)}" width="${bw - 2}" height="${Math.max(0, y(0) - y(v))}" rx="2" fill="${ser.color}"/>`;
      s += `<text x="${x + bw / 2}" y="${y(v) - 4}" text-anchor="middle" font-size="13.7" font-weight="700" fill="${ser.color}">${fmt(v)}</text>`;
    });
    s += `<text x="${pl + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" font-size="14.3" fill="#293272">${esc(l)}</text>`;
  });
  return s + "</svg>";
}

/** Two-series line chart (authority vs national), shared y scale. */
export function lineChart(labels: (string | number)[], a: (number | null)[], b: (number | null)[], o: BarOpts = {}): string {
  const W = o.width ?? 360, H = o.height ?? 200, pl = 10, pr = 10, pt = 26, pb = 26;
  const vals = [...a, ...b].filter((v): v is number => v !== null);
  const max = Math.max(1, ...vals) * 1.2, min = 0;
  const x = (i: number) => pl + 14 + i * ((W - pl - pr - 28) / Math.max(1, labels.length - 1));
  const y = (v: number) => pt + (H - pt - pb) * (1 - (v - min) / (max - min));
  const path = (arr: (number | null)[]) => arr.map((v, i) => (v === null ? "" : `${i === 0 || arr[i - 1] === null ? "M" : "L"}${x(i)},${y(v)}`)).join(" ");
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  s += `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}"/>`;
  s += `<path d="${path(b)}" fill="none" stroke="${COLORS.nat}" stroke-width="2.2"/>`;
  s += `<path d="${path(a)}" fill="none" stroke="${COLORS.primary}" stroke-width="3"/>`;
  labels.forEach((l, i) => {
    if (a[i] !== null) s += `<circle cx="${x(i)}" cy="${y(a[i]!)}" r="4" fill="${COLORS.primary}"/><text x="${x(i)}" y="${y(a[i]!) - 9}" text-anchor="middle" font-size="14.3" font-weight="700" fill="${COLORS.primary}">${fmt(a[i]!, 2)}</text>`;
    if (b[i] !== null) s += `<circle cx="${x(i)}" cy="${y(b[i]!)}" r="3" fill="${COLORS.nat}"/><text x="${x(i)}" y="${y(b[i]!) + 15}" text-anchor="middle" font-size="13.7" fill="${COLORS.nat}">${fmt(b[i]!, 2)}</text>`;
    s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="14.3" fill="#293272">${l}</text>`;
  });
  return s + "</svg>";
}

type PairRow = { label: string; a: number | null; b: number | null };
/** Horizontal paired bars: authority vs comparison (percentages). `sort` orders categories high → low by the authority value. */
export function pairBars(rows: PairRow[], unit = "%", sort = false, width = 360, rowH = 46): string {
  if (sort) rows = [...rows].sort((p, q) => (q.a ?? -1) - (p.a ?? -1));
  const W = width, rh = rowH, H = rows.length * rh + 6;
  // label column: 150 units, wider when the longest label needs it (about 7.4 units per character) plus a gap before the bars
  const lw = Math.min(W * 0.62, Math.max(150, Math.max(0, ...rows.map((r) => r.label.length)) * 7.4 + 14));
  const max = Math.max(1, ...rows.flatMap((r) => [r.a ?? 0, r.b ?? 0])) * 1.05;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  rows.forEach((r, i) => {
    const top = i * rh + 2, bw = W - lw - 46;
    s += `<text x="${W - 2}" y="${top + 17}" text-anchor="end" font-size="13.7" fill="${COLORS.ink}">${esc(r.label)}</text>`;
    const draw = (v: number | null, yy: number, c: string) => {
      if (v === null) return "";
      const w = (v / max) * bw;
      return `<rect x="${W - lw - w}" y="${yy}" width="${w}" height="13" rx="3" fill="${c}"/><text x="${W - lw - w - 4}" y="${yy + 11}" text-anchor="end" font-size="14.3" font-weight="700" fill="${c}">${fmt(v, 0)}${unit}</text>`;
    };
    s += draw(r.a, top + 4, COLORS.primary) + draw(r.b, top + 21, COLORS.nat);
  });
  return s + "</svg>";
}

/** Single-series horizontal bars, sorted high → low, with an optional reference (average) line. */
export function hbars(rows: { label: string; v: number | null; highlight?: boolean }[], o: { unit?: string; decimals?: number; avg?: number | null; avgLabel?: string; width?: number; rowH?: number } = {}): string {
  const sorted = [...rows].sort((p, q) => (q.v ?? -1) - (p.v ?? -1));
  const hasAvg = o.avg !== undefined && o.avg !== null;
  const W = o.width ?? 360, rh = o.rowH ?? 26, top0 = hasAvg ? 20 : 2, H = sorted.length * rh + top0 + 4, lw = W > 500 ? 170 : 130, bw = W - lw - 46;
  const max = Math.max(1e-9, ...sorted.map((r) => r.v ?? 0), o.avg ?? 0) * 1.05;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  sorted.forEach((r, i) => {
    const t = top0 + i * rh, w = ((r.v ?? 0) / max) * bw;
    const above = hasAvg && (r.v ?? 0) > o.avg!;
    const c = r.highlight ? COLORS.accent : above ? COLORS.above : COLORS.primary;
    s += `<text x="${W - 2}" y="${t + 14}" text-anchor="end" font-size="14.3" font-weight="${r.highlight ? 700 : 400}" fill="${COLORS.ink}">${esc(r.label)}</text>`;
    if (r.v !== null) s += `<rect x="${W - lw - w}" y="${t + 5}" width="${w}" height="15" rx="3" fill="${c}" opacity="${r.highlight ? 1 : 0.85}"/><text x="${W - lw - w - 4}" y="${t + 15}" text-anchor="end" font-size="13.7" font-weight="700" fill="${c}">${fmt(r.v, o.decimals ?? 1)}${o.unit ?? ""}</text>`;
  });
  if (hasAvg) {
    const ax = W - lw - (o.avg! / max) * bw;
    s += `<line x1="${ax}" x2="${ax}" y1="12" y2="${H}" stroke="${COLORS.avg}" stroke-width="2" stroke-dasharray="4 3"/><text x="${ax}" y="10" text-anchor="middle" font-size="13" font-weight="700" fill="${COLORS.avg}">${esc(o.avgLabel ?? "ממוצע")} ${fmt(o.avg, o.decimals ?? 1)}</text>`;
  }
  return s + "</svg>";
}

/** "Blood test" gauge: value bar with the group average as a reference line; above-average values in red-orange. */
export function gauge(value: number | null, avg: number | null, max: number): string {
  if (value === null || !(max > 0)) return "";
  const W = 120, H = 18, x = (v: number) => W - 4 - (Math.min(v, max) / max) * (W - 8);
  const above = avg !== null && value > avg;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="120" height="18" role="img"><rect x="4" y="7" width="${W - 8}" height="5" rx="2.5" fill="#e3e9ef"/>`;
  s += `<rect x="${x(value)}" y="7" width="${W - 4 - x(value)}" height="5" rx="2.5" fill="${above ? COLORS.above : COLORS.primary}"/>`;
  if (avg !== null) s += `<line x1="${x(avg)}" x2="${x(avg)}" y1="1" y2="17" stroke="${COLORS.avg}" stroke-width="2"/>`;
  return s + "</svg>";
}

/** Four-square quartile "traffic light"; the authority's quartile is marked with an empty (uncoloured) circle. */
const LIGHT_COLORS: Record<string, string> = { green: "#6cc28c", lightgreen: "#f3dc7c", orange: "#f5a96b", red: "#ee8b8b" };
/** Real traffic light in pastel colours (red on top, green at the bottom), the authority's quartile drawn larger.
 *  Horizontal (default) for table rows, vertical ("v") for the summary cards. */
export function quartileLight(q: string | null, dir: "h" | "v" = "h"): string {
  const order = ["red", "orange", "lightgreen", "green"]; // top -> bottom
  const gap = 15, pad = 8, r0 = 5.2, r1 = 7.4, long = pad * 2 + gap * 3 + 4, short = 24;
  const dots = order.map((c, i) => {
    const sel = c === q, p = pad + 2 + i * gap, r = sel ? r1 : r0;
    const [cx, cy] = dir === "v" ? [short / 2, p] : [long - p, short / 2]; // horizontal: green at the right (RTL reading order)
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${LIGHT_COLORS[c]}"${sel ? ' stroke="#fff" stroke-width="1.6"' : ' opacity=".55"'}/>`;
  }).join("");
  const [w, h] = dir === "v" ? [short, long] : [long, short];
  return `<span class="qlight ${dir}" title="רבעון בדירוג הארצי"><svg viewBox="0 0 ${w} ${h}" width="${dir === "v" ? 6.5 : 14}mm" height="${dir === "v" ? 17 : 4.3}mm" role="img"><rect width="${w}" height="${h}" rx="${short / 2}" fill="#293272"/>${dots}</svg></span>`;
}

export const legendAuth = (name: string, nat = "ארצי") =>
  `<div class="legend"><span><i style="background:${COLORS.primary}"></i>${esc(name)}</span><span><i style="background:${COLORS.nat}"></i>${esc(nat)}</span></div>`;

// ---------------------------------------------------------------------------------------------------------------
// Charts of the reference bulletin: stacked columns with a dashed trend, columns with national marker lines
// (value label above the bar, small national label beside the line), and plain trend columns.
// ---------------------------------------------------------------------------------------------------------------
const trendLine = (xs: number[], ys: number[]) => {
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
  const sl = xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / den;
  return (x: number) => my + sl * (x - mx);
};

/** Columns, value label above each bar, national value as a marker line with its own small label to the right of the bar. */
export function marksChart(labels: (string | number)[], values: (number | null)[], marks: (number | null)[] | null, o: { width?: number; height?: number; unit?: string; decimals?: number; valueColor?: string } = {}): string {
  const W = o.width ?? 470, H = o.height ?? 170, pl = 6, pr = 6, pt = 24, pb = 24, dec = o.decimals ?? 0;
  const rd = (v: number) => Number(v.toFixed(dec));
  const all = [...values, ...(marks ?? [])].filter((v): v is number => v !== null).map(rd);
  const max = Math.max(1e-9, ...all) * 1.1;
  const bw = (W - pl - pr) / labels.length, wBar = bw * 0.4;
  const y = (v: number) => pt + (H - pt - pb) * (1 - rd(v) / max);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img"><line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}" stroke-width="1.4"/>`;
  let top = "";
  labels.forEach((l, i) => {
    const x0 = pl + i * bw + (bw - wBar) / 2 - bw * 0.07, v = values[i], m = marks?.[i];
    if (v !== null && v !== undefined) {
      s += `<rect x="${x0}" y="${y(v)}" width="${wBar}" height="${Math.max(0, y(0) - y(v))}" rx="2.5" fill="${COLORS.primary}"/>`;
      top += `<text x="${x0 + wBar / 2}" y="${(m !== null && m !== undefined && Math.abs(y(m) - y(v)) < 18 ? Math.min(y(v), y(m) - 4) : y(v)) - 5}" text-anchor="middle" font-size="13.5" font-weight="700" fill="${o.valueColor ?? COLORS.ink}" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${fmt(v, dec)}${o.unit ?? ""}</text>`;
    }
    if (m !== null && m !== undefined) {
      s += `<line x1="${x0 - 5}" x2="${x0 + wBar + 5}" y1="${y(m)}" y2="${y(m)}" stroke="${COLORS.mark}" stroke-width="3" stroke-linecap="round"/>`;
      top += `<text x="${x0 + wBar + 8}" y="${y(m) + 4}" text-anchor="start" font-size="10.5" font-weight="600" fill="${COLORS.mark}" stroke="#fff" stroke-width="3" paint-order="stroke">${fmt(m, dec)}${o.unit ?? ""}</text>`;
    }
    s += `<text x="${x0 + wBar / 2}" y="${H - 6}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#4a5578">${esc(l)}</text>`;
  });
  return s + top + "</svg>";
}

/** Stacked columns (severe below, fatal as the dark cap), total above each column, dashed linear trend over the totals. */
/** Corner badge: arrow + % change of the last year against the average of the previous years (decrease = green, increase = red). */
function changeBadge(values: number[], W: number): string {
  const prev = values.slice(0, -1), last = values[values.length - 1];
  if (prev.length < 2 || last === undefined) return "";
  const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
  if (!avg) return "";
  const ch = Math.round(((last - avg) / avg) * 100), up = ch > 0, flat = ch === 0;
  const col = flat ? "#7a869c" : up ? "#d64541" : "#2e9e5b";
  const arrow = flat ? "M-6,0 L6,0 M2,-4 L6,0 L2,4" : up ? "M-5,4 L5,-4 M-1,-4 L5,-4 L5,2" : "M-5,-4 L5,4 M5,-2 L5,4 L-1,4";
  return `<g transform="translate(${W - 78},12)"><rect x="-10" y="-11" width="86" height="22" rx="11" fill="${col}" opacity=".12"/><path d="${arrow}" transform="translate(4,0)" stroke="${col}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="16" y="5" font-size="13" font-weight="700" fill="${col}">${ch > 0 ? "+" : ""}${ch}%</text></g>`;
}

export function stackedYears(labels: (string | number)[], bottom: number[], cap: number[], o: { width?: number; height?: number } = {}): string {
  const W = o.width ?? 470, H = o.height ?? 170, pl = 8, pr = 8, pt = 24, pb = 24;
  const tot = bottom.map((b, i) => b + cap[i]!);
  const max = Math.max(1, ...tot) * 1.12, bw = (W - pl - pr) / labels.length, wBar = bw * 0.5;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const tr = trendLine(tot.map((_, i) => i), tot);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img"><line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}" stroke-width="1.4"/>`;
  let top = "";
  labels.forEach((l, i) => {
    const x0 = pl + i * bw + (bw - wBar) / 2;
    s += `<rect x="${x0}" y="${y(bottom[i]!)}" width="${wBar}" height="${Math.max(0, y(0) - y(bottom[i]!))}" fill="${COLORS.severe}"/>`;
    if (cap[i]) s += `<rect x="${x0}" y="${y(tot[i]!)}" width="${wBar}" height="${Math.max(2.5, y(bottom[i]!) - y(tot[i]!) - 1.5)}" rx="1.5" fill="${COLORS.fatal}"/>`;
    top += `<text x="${x0 + wBar / 2}" y="${y(tot[i]!) - 5}" text-anchor="middle" font-size="13.5" font-weight="700" fill="${COLORS.ink}" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${tot[i]}</text>`;
    s += `<text x="${x0 + wBar / 2}" y="${H - 6}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#4a5578">${esc(l)}</text>`;
  });
  const x1 = pl + bw / 2, x2 = W - pr - bw / 2;
  s += `<line x1="${x1}" x2="${x2}" y1="${y(tr(0))}" y2="${y(tr(labels.length - 1))}" stroke="#5b6b84" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  return s + top + changeBadge(tot, W) + "</svg>";
}

/** Plain columns with the value above and a dashed linear trend. */
export function trendColumns(labels: (string | number)[], values: number[], o: { width?: number; height?: number } = {}): string {
  const W = o.width ?? 470, H = o.height ?? 150, pl = 8, pr = 8, pt = 24, pb = 24;
  const max = Math.max(1, ...values) * 1.15, bw = (W - pl - pr) / labels.length, wBar = bw * 0.42;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const tr = trendLine(values.map((_, i) => i), values);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img"><line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="${COLORS.grid}" stroke-width="1.4"/>`;
  let top = "";
  labels.forEach((l, i) => {
    const x0 = pl + i * bw + (bw - wBar) / 2;
    s += `<rect x="${x0}" y="${y(values[i]!)}" width="${wBar}" height="${Math.max(0, y(0) - y(values[i]!))}" rx="2.5" fill="${COLORS.primary}"/>`;
    top += `<text x="${x0 + wBar / 2}" y="${y(values[i]!) - 5}" text-anchor="middle" font-size="13.5" font-weight="700" fill="${COLORS.ink}" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${values[i]}</text>`;
    s += `<text x="${x0 + wBar / 2}" y="${H - 6}" text-anchor="middle" font-size="12.5" font-weight="500" fill="#4a5578">${esc(l)}</text>`;
  });
  s += `<line x1="${pl + bw / 2}" x2="${W - pr - bw / 2}" y1="${y(tr(0))}" y2="${y(tr(labels.length - 1))}" stroke="#5b6b84" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  return s + top + changeBadge(values, W) + "</svg>";
}
