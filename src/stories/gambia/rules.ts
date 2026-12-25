import { clamp, lerp, type Pt } from '../../geo.ts';

/** The 1889 rule: upriver, the border runs this far from the river. */
export const REACH = 10;
/** River points (in shape.json) where the 10 km rule takes over from the straight lines, and where the river leaves the country. */
const FROM = 44;
const TO = 306;

const KM_LAT = 111.195;
const KM_LON = KM_LAT * Math.cos((13.4 * Math.PI) / 180);
export const toKm = ([lon, lat]: Pt): Pt => [(lon + 15) * KM_LON, (lat - 13.4) * KM_LAT];
export const fromKm = ([x, y]: Pt): Pt => [x / KM_LON - 15, y / KM_LAT + 13.4];

export function buildVoyage(riverLonLat: Pt[]) {
  const river = riverLonLat.slice(FROM, TO + 1).map(toKm);
  const run = [0];
  for (let i = 1; i < river.length; i++) run.push(run[i - 1] + Math.hypot(river[i][0] - river[i - 1][0], river[i][1] - river[i - 1][1]));
  const length = run[run.length - 1];

  /** The place on the river after s kilometres of sailing. */
  function at(s: number): Pt {
    const d = clamp(s, 0, length);
    let i = 1;
    while (i < run.length - 1 && run[i] < d) i++;
    const t = (d - run[i - 1]) / (run[i] - run[i - 1] || 1);
    return [lerp(river[i - 1][0], river[i][0], t), lerp(river[i - 1][1], river[i][1], t)];
  }

  /** How far along the river the place nearest to p is. Far-off stretches cost a little, so the boat doesn't jump across bends. */
  function nearest(p: Pt, s: number): number {
    let [best, cost] = [s, Infinity];
    for (let d = 0; d <= length; d += 0.5) {
      const q = at(d);
      const c = Math.hypot(p[0] - q[0], p[1] - q[1]) + Math.abs(d - s) * 0.08;
      if (c < cost) [best, cost] = [d, c];
    }
    return best;
  }

  /**
   * The edge of everything within `reach` km of the river sailed so far, as one closed ring. It's the 0 line of
   * a grid of distances: walk the grid's edges and join up the places where the distance passes `reach`.
   */
  function swept(s: number, reach = REACH, cell = 1): Pt[] {
    const track = [...river.filter((_, i) => run[i] < s), at(s)];
    const pad = reach + 2 * cell;
    const [xs, ys] = [track.map((p) => p[0]), track.map((p) => p[1])];
    const [x0, y0] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
    const nx = Math.ceil((Math.max(...xs) + pad - x0) / cell) + 1;
    const ny = Math.ceil((Math.max(...ys) + pad - y0) / cell) + 1;
    const far = new Float32Array(nx * ny).fill(reach + 2 * cell);
    track.forEach((b, k) => {
      const a = track[Math.max(0, k - 1)];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy || 1;
      const span = (lo: number, hi: number, from: number, n: number) =>
        [Math.max(0, Math.floor((lo - pad - from) / cell)), Math.min(n - 1, Math.ceil((hi + pad - from) / cell))] as const;
      const [i0, i1] = span(Math.min(a[0], b[0]), Math.max(a[0], b[0]), x0, nx);
      const [j0, j1] = span(Math.min(a[1], b[1]), Math.max(a[1], b[1]), y0, ny);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const [px, py] = [x0 + i * cell - a[0], y0 + j * cell - a[1]];
          const t = clamp((px * dx + py * dy) / len);
          // Math.sqrt is many times faster than Math.hypot, and this runs for every frame of the voyage.
          const d = Math.sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2);
          if (d < far[j * nx + i]) far[j * nx + i] = d;
        }
    });

    // Every grid square the edge passes through links two of its sides. Sides are numbered: 2k to the right of point k, 2k+1 above it.
    const links = new Map<number, number[]>();
    const spot = (side: number): Pt => {
      const k = side >> 1;
      const [i, j] = [k % nx, Math.floor(k / nx)];
      const up = side & 1;
      const t = (reach - far[k]) / (far[up ? k + nx : k + 1] - far[k]);
      return [x0 + (i + (up ? 0 : t)) * cell, y0 + (j + (up ? t : 0)) * cell];
    };
    const link = (a: number, b: number) => {
      for (const [p, q] of [[a, b], [b, a]]) links.set(p, [...(links.get(p) ?? []), q]);
    };
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        const inside = [k, k + 1, k + nx + 1, k + nx].map((n) => far[n] < reach);
        const sides = [2 * k, 2 * (k + 1) + 1, 2 * (k + nx), 2 * k + 1].filter((_, n) => inside[n] !== inside[(n + 1) % 4]);
        for (let n = 0; n + 1 < sides.length; n += 2) link(sides[n], sides[n + 1]);
      }

    // The longest ring is the outside edge. Shorter ones are holes in the bends.
    let outside: number[] = [];
    const seen = new Set<number>();
    for (const start of links.keys()) {
      if (seen.has(start)) continue;
      const ring: number[] = [];
      let next: number | undefined = start;
      while (next !== undefined) {
        seen.add(next);
        ring.push(next);
        next = links.get(next)!.find((n) => !seen.has(n));
      }
      if (ring.length > outside.length) outside = ring;
    }
    return outside.map(spot);
  }

  /** The part of a ring that goes from near a, round the eastern end, to near b. */
  function roundTheEast(ring: Pt[], a: Pt, b: Pt): Pt[] {
    const near = (p: Pt) => ring.reduce((m, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(ring[m][0] - p[0], ring[m][1] - p[1]) ? i : m), 0);
    const [from, to] = [near(a), near(b)];
    const n = ring.length;
    const walk = (step: 1 | -1) => {
      const out = [ring[from]];
      for (let i = from; i !== to; ) out.push(ring[(i = (i + step + n) % n)]);
      return out;
    };
    const [one, two] = [walk(1), walk(-1)];
    const east = (l: Pt[]) => Math.max(...l.map((p) => p[0]));
    return east(one) > east(two) ? one : two;
  }

  return { length, at, nearest, swept, roundTheEast };
}
