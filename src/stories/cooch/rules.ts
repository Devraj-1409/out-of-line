import { inRing, meet, type Pt } from '../../geo.ts';

export type Side = 'in' | 'bd';
export type Loop = { o: Side; d: number; in: number; r: Pt[] };
export type Shape = { border: Pt[]; loops: Loop[]; dahagram: number; nest: { o: Side; r: Pt[] }[] };

/** The enclave of Dasiar Chhara, seen from close by in "Life inside". */
export const DASIAR = 4;

/** The way out of the jute field. Every leg crosses exactly one border. */
export const WALK: Pt[] = [
  [88.7625, 26.15008],
  [88.7613, 26.1475],
  [88.7572, 26.1473],
  [88.7455, 26.1465],
];

/** The loops with the finer nest rings in place of the coarser ones, outermost first, each with its number in shape.json. */
export function allLoops(D: Shape): (Loop & { id: number })[] {
  const field = D.loops.findIndex((l) => l.d === 2);
  const middle = D.loops[field].in;
  const finer = new Map([field, middle, D.loops[middle].in].map((id, i) => [id, D.nest[i].r]));
  return D.loops.map((l, id) => ({ ...l, id, r: finer.get(id) ?? l.r })).sort((a, b) => a.d - b.d);
}

/** Whose land a place is on. `ground` is the owner where there's no loop around it. Loops must be outermost first. */
export function ownerAt(p: Pt, loops: { o: Side; r: Pt[] }[], ground: Side): Side {
  let owner = ground;
  for (const l of loops) if (inRing(p[0], p[1], l.r)) owner = l.o;
  return owner;
}

/** How many borders you cross walking straight from a to b. */
export const crossings = (a: Pt, b: Pt, loops: { r: Pt[] }[]) =>
  loops.reduce((n, l) => n + l.r.filter((p, i) => i > 0 && meet(l.r[i - 1], p, a, b) !== null).length, 0);

/** Where the camera looks: the point of the map in the middle of the picture, and how far it is zoomed in. */
export type Cam = { c: Pt; k: number };

/** From one camera to another in a straight zoom: the same share of the way takes the same share of the magnifying. */
export function between(a: Cam, b: Cam, t: number): Cam {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const k = a.k * (b.k / a.k) ** t;
  const w = Math.abs(Math.log(b.k / a.k)) < 0.01 ? t : (1 / k - 1 / a.k) / (1 / b.k - 1 / a.k);
  return { k, c: [a.c[0] + (b.c[0] - a.c[0]) * w, a.c[1] + (b.c[1] - a.c[1]) * w] };
}

/** Cuts a shape off at the edges of a box, so nothing far outside the screen has to be drawn. */
export function clip(ring: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  const cuts: [axis: 0 | 1, at: number, keep: 1 | -1][] = [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]];
  return cuts.reduce((pts, [axis, at, keep]) => {
    const out: Pt[] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + pts.length - 1) % pts.length];
      const [pin, qin] = [(p[axis] - at) * keep >= 0, (q[axis] - at) * keep >= 0];
      if (pin !== qin) {
        const t = (at - q[axis]) / (p[axis] - q[axis]);
        out.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
      }
      if (pin) out.push(p);
    });
    return out;
  }, ring);
}
