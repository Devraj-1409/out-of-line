export type Pt = [number, number];

/** How many points the shared line always has, so any shape can bend into any other. */
export const POINTS = 1200;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lineLength = (line: Pt[]) => line.reduce((sum, p, i) => (i ? sum + dist(line[i - 1], p) : 0), 0);

/** n points spaced evenly along the line, both ends included. */
export function resample(line: Pt[], n: number): Pt[] {
  const step = lineLength(line) / (n - 1);
  const out: Pt[] = [[...line[0]]];
  let i = 1;
  let from = line[0];
  let need = step;
  while (out.length < n - 1 && i < line.length) {
    const d = dist(from, line[i]);
    if (d >= need && d > 0) {
      const t = need / d;
      from = [lerp(from[0], line[i][0], t), lerp(from[1], line[i][1], t)];
      out.push(from);
      need = step;
    } else {
      need -= d;
      from = line[i++];
    }
  }
  while (out.length < n) out.push([...line[line.length - 1]]);
  return out;
}

/** One line of POINTS points from several parts. Give two lines the same shares and their parts line up when one bends into the other. */
export function joinParts(parts: Pt[][], shares: number[]): Pt[] {
  const total = shares.reduce((a, b) => a + b, 0);
  let sum = 0;
  let used = 0;
  return parts.flatMap((part, i) => {
    sum += shares[i];
    const n = Math.round((sum / total) * POINTS) - used;
    used += n;
    return resample(part, n);
  });
}

export const mix = (a: Pt[], b: Pt[], t: number): Pt[] =>
  t <= 0 ? a : t >= 1 ? b : a.map((p, i) => [lerp(p[0], b[i][0], t), lerp(p[1], b[i][1], t)]);

export const toPath = (pts: Pt[], close = false) =>
  pts.length ? `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}${close ? 'Z' : ''}` : '';

/** p pushed straight out from the middle of the screen, far past its edge. */
export function beyond(p: Pt, middle: Pt, reach = 6000): Pt {
  const d = dist(p, middle) || 1;
  return [middle[0] + ((p[0] - middle[0]) / d) * reach, middle[1] + ((p[1] - middle[1]) / d) * reach];
}

/** Everything on the left-hand side of a line that crosses the screen. That's above it, when it runs left to right. */
export function leftSide(line: Pt[], middle: Pt): Pt[] {
  const angle = (p: Pt) => Math.atan2(p[1] - middle[1], p[0] - middle[0]);
  const end = angle(line[line.length - 1]);
  const turn = (((end - angle(line[0])) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const rim = Array.from({ length: 25 }, (_, i): Pt => {
    const a = end - (turn * i) / 24;
    return beyond([middle[0] + Math.cos(a), middle[1] + Math.sin(a)], middle);
  });
  return [...line, ...rim];
}

export function inRing(x: number, y: number, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Every x where a level line at height y crosses the ring, in no particular order. */
export function levelCuts(y: number, ring: Pt[]): number[] {
  return ring.flatMap(([xi, yi], i) => {
    const [xj, yj] = ring[(i || ring.length) - 1];
    return yi > y !== yj > y ? [((xj - xi) * (y - yi)) / (yj - yi) + xi] : [];
  });
}

/** How far along a→b it meets c→d (0 to 1), or null if it doesn't. */
export function meet(a: Pt, b: Pt, c: Pt, d: Pt): number | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  // Lines that are parallel to within rounding error never cross.
  if (Math.abs(den) < 1e-9 * Math.hypot(rx, ry) * Math.hypot(sx, sy)) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

export function nearestOnRing(p: Pt, ring: Pt[]): Pt {
  let best = ring[0];
  let bestD = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1));
    const q: Pt = [a[0] + dx * t, a[1] + dy * t];
    const d = dist(p, q);
    if (d < bestD) [best, bestD] = [q, d];
  }
  return best;
}

export const ringArea = (r: Pt[]) =>
  Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;

const rad = (d: number) => (d * Math.PI) / 180;

export function geodesicKm(a: Pt, b: Pt): number {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

/** Area of a lon/lat ring on the WGS84 ellipsoid. */
export function lonLatAreaKm2(ring: Pt[]): number {
  const a = 6378.137;
  const e2 = 0.00669437999014;
  const e = Math.sqrt(e2);
  const q = (lat: number) => {
    const s = Math.sin(rad(lat));
    return (1 - e2) * (s / (1 - e2 * s * s) - Math.log((1 - e * s) / (1 + e * s)) / (2 * e));
  };
  let sum = 0;
  ring.forEach((p, i) => {
    const r = ring[(i + 1) % ring.length];
    const parts = Math.max(1, Math.ceil(geodesicKm(p, r) / 5));
    for (let k = 0; k < parts; k++) {
      const at = (t: number) => q(lerp(p[1], r[1], t));
      sum += (rad(r[0] - p[0]) / parts) * ((at(k / parts) + at((k + 1) / parts)) / 2);
    }
  });
  return (Math.abs(sum) * a * a) / 2;
}
