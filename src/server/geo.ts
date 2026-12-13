// Israeli Transverse Mercator (EPSG:2039, GRS80) -> WGS84 lon/lat, plus a compact geometry codec.

const a = 6378137, f = 1 / 298.257222101;
const n = f / (2 - f);
const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const k0 = 1.0000067, FE = 219529.584, FN = 626907.39;
const lat0 = (31 + 44 / 60 + 3.8782 / 3600) * (Math.PI / 180);
const lon0 = 35 + 12 / 60 + 16.261 / 3600;

const alpha = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180, (13 * n ** 2) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440, (61 * n ** 3) / 240 - (103 * n ** 4) / 140, (49561 * n ** 4) / 161280];
const beta = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - n ** 4 / 360, n ** 2 / 48 + n ** 3 / 15 - (437 * n ** 4) / 1440, (17 * n ** 3) / 480 - (37 * n ** 4) / 840, (4397 * n ** 4) / 161280];
const delta = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3 + (116 * n ** 4) / 45, (7 * n ** 2) / 3 - (8 * n ** 3) / 5 - (227 * n ** 4) / 45, (56 * n ** 3) / 15 - (136 * n ** 4) / 35, (4279 * n ** 4) / 630];

const S0 = (() => {
  const e = (2 * Math.sqrt(n)) / (1 + n);
  const s = Math.sin(lat0);
  const t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s));
  const xi0p = Math.atan(t);
  const xi0 = xi0p + alpha.reduce((sum, al, j) => sum + al * Math.sin(2 * (j + 1) * xi0p), 0);
  return k0 * A * xi0;
})();

/** ITM easting/northing (metres) -> [lon, lat] in degrees. */
export function itmToWgs84(E: number, N: number): [number, number] {
  const xi = (N - FN + S0) / (k0 * A);
  const eta = (E - FE) / (k0 * A);
  let xip = xi, etap = eta;
  beta.forEach((b, j) => {
    const k = 2 * (j + 1);
    xip -= b * Math.sin(k * xi) * Math.cosh(k * eta);
    etap -= b * Math.cos(k * xi) * Math.sinh(k * eta);
  });
  const chi = Math.asin(Math.sin(xip) / Math.cosh(etap));
  const lat = chi + delta.reduce((sum, d, j) => sum + d * Math.sin(2 * (j + 1) * chi), 0);
  const lon = lon0 + (Math.atan2(Math.sinh(etap), Math.cos(xip)) * 180) / Math.PI;
  return [lon, (lat * 180) / Math.PI];
}

const SCALE = 1e5;

/** Encode MultiLineString parts as delta-coded integers (1e-5 degree ≈ 1 m): "x0,y0,dx,dy,...;x0,y0,...". */
export function encodeParts(parts: number[][][]): string {
  return parts
    .map((pts) => {
      const out: number[] = [];
      let px = 0, py = 0;
      pts.forEach((p, i) => {
        const x = Math.round(p[0]! * SCALE), y = Math.round(p[1]! * SCALE);
        out.push(i === 0 ? x : x - px, i === 0 ? y : y - py);
        px = x; py = y;
      });
      return out.join(",");
    })
    .join(";");
}

export function decodeParts(s: string): [number, number][][] {
  return s.split(";").map((part) => {
    const v = part.split(",").map(Number);
    const pts: [number, number][] = [];
    let x = 0, y = 0;
    for (let i = 0; i + 1 < v.length; i += 2) {
      x = i === 0 ? v[0]! : x + v[i]!;
      y = i === 0 ? v[1]! : y + v[i + 1]!;
      pts.push([x / SCALE, y / SCALE]);
    }
    return pts;
  });
}
