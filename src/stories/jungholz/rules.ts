import { clamp, dist, lerp, lineLength, smooth, type Pt } from '../../geo.ts';

export type Shape = { point: Pt; west: Pt[]; loop: Pt[]; east: Pt[] };
/** A view of the ground: where the summit point is on screen, and how many metres one pixel covers. */
export type Lens = { at: Pt; perPixel: number };

/** How wide the view is when you're all the way in, in metres. */
export const CLOSEST = 0.003;
/** How far off the screen the line is still drawn, in pixels. Further out than this, it is cut. */
const LONGEST = 14_000;

/** Metres east and south of the summit point. Close up, a millimetre matters, so every part starts at exactly nought. */
export function onTheGround(shape: Shape) {
  const [lon, lat] = shape.point;
  const squash = Math.cos((lat * Math.PI) / 180) * 111_195;
  const metres = (part: Pt[]) => part.map((p): Pt => [(p[0] - lon) * squash, (lat - p[1]) * 111_195]);
  const zero: Pt = [0, 0];
  const loop = metres(shape.loop).slice(1, -1);
  const middle = Math.round(loop.length / 2);
  // Four arms, all leaving the point: in from the south, out along the loop, back along the loop, and off to the east.
  return {
    west: [zero, ...metres(shape.west).slice(0, -1).reverse()],
    out: [zero, ...loop.slice(0, middle + 1)],
    back: [zero, ...loop.slice(middle).reverse()],
    east: [zero, ...metres(shape.east).slice(1)],
  };
}
export type Ground = ReturnType<typeof onTheGround>;

/** The arm from the point to where it first gets `reach` metres away. */
export function cut(arm: Pt[], reach: number): Pt[] {
  const end = arm.findIndex((p) => Math.hypot(...p) > reach);
  if (end < 0) return arm;
  const [a, b] = [arm[end - 1], arm[end]];
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    if (Math.hypot(lerp(a[0], b[0], t), lerp(a[1], b[1], t)) > reach) hi = t;
    else lo = t;
  }
  return [...arm.slice(0, end), [lerp(a[0], b[0], lo), lerp(a[1], b[1], lo)]];
}

/** Round the far side of the loop, high above the screen, from the end of one arm to due north. */
function rim(from: Pt, reach: number, turn: 1 | -1): Pt[] {
  const start = Math.atan2(from[1], from[0]);
  let sweep = -Math.PI / 2 - start;
  if (turn < 0 && sweep > 0) sweep -= 2 * Math.PI;
  if (turn > 0 && sweep < 0) sweep += 2 * Math.PI;
  return Array.from({ length: 13 }, (_, i): Pt => {
    const a = start + (sweep * i) / 12;
    return [Math.cos(a) * reach, Math.sin(a) * reach];
  });
}

/** n points along an arm, packed closer together near the point, where people look. */
function spread(arm: Pt[], n: number): Pt[] {
  const total = lineLength(arm);
  const out: Pt[] = [];
  let k = 1;
  let passed = 0;
  for (let i = 0; i < n; i++) {
    const want = total * (i / (n - 1)) ** 1.7;
    while (k < arm.length - 1 && passed + dist(arm[k - 1], arm[k]) < want) passed += dist(arm[k - 1], arm[k++]);
    const t = clamp((want - passed) / (dist(arm[k - 1], arm[k]) || 1));
    out.push([lerp(arm[k - 1][0], arm[k][0], t), lerp(arm[k - 1][1], arm[k][1], t)]);
  }
  return out;
}

/** Points per arm. Together they are POINTS. The summit point is the last of the first arm. */
export const ARMS = [200, 400, 400, 200] as const;
export const AT_POINT = ARMS[0] - 1;

/** The whole border through a lens, as POINTS points on screen. `need` is how many metres of it the first view shows. */
export function borderLine(ground: Ground, { at, perPixel }: Lens, need: number): Pt[] {
  const reach = Math.min(need, LONGEST * perPixel);
  let [west, out, back, east] = [ground.west, ground.out, ground.back, ground.east].map((arm) => cut(arm, reach));
  if (out.length < ground.out.length || back.length < ground.back.length) {
    // New lists, because an arm that wasn't cut is still the original.
    out = [...out, ...rim(out[out.length - 1], reach, -1)];
    back = [...back, ...rim(back[back.length - 1], reach, 1)];
  }
  const line = [
    ...spread(west, ARMS[0]).reverse(),
    ...spread(out, ARMS[1]),
    ...spread(back, ARMS[2]).reverse(),
    ...spread(east, ARMS[3]),
  ];
  return line.map((p) => [at[0] + p[0] / perPixel, at[1] + p[1] / perPixel]);
}

/** Zooming by equal steps feels even when every step multiplies the scale by the same amount. */
export const zoomed = (from: number, to: number, t: number) => Math.exp(lerp(Math.log(from), Math.log(to), t));

/** The summit slides to its place in the first bit of the zoom, while the whole village is still in sight. */
export const settled = (from: number, now: number) => smooth(clamp(Math.log(from / now) / Math.log(10)));

/** 4823 becomes "4.8 km", 0.0031 becomes "3 mm". */
export function sayWidth(metres: number, words = false): string {
  const units: [number, string, string][] = [[1000, 'km', 'kilometres'], [1, 'm', 'metres'], [0.01, 'cm', 'centimetres'], [0, 'mm', 'millimetres']];
  const [size, short, long] = units.find(([u]) => metres >= u * 0.995)!;
  const n = Number((metres / (size || 0.001)).toPrecision(2));
  return `${n} ${words ? (n === 1 ? long.slice(0, -1) : long) : short}`;
}

/** Things to meet on the way in, with their real size in metres. `aside` moves them sideways, in their own widths. */
export const THINGS = [
  { id: 'pitch', name: 'football pitch, 105 m', size: 105, aside: -0.3 },
  { id: 'hut', name: 'mountain hut, 12 m', size: 12, aside: 0.1 },
  { id: 'cow', name: 'cow, 2.4 m', size: 2.4, aside: -0.1 },
  { id: 'boot', name: 'hiking boot, 30 cm', size: 0.3, aside: 0.1 },
  { id: 'coin', name: '2 euro coin, 26 mm', size: 0.02575, aside: -0.1 },
  { id: 'ant', name: 'ant, 5 mm', size: 0.005, aside: 0.1 },
  { id: 'salt', name: 'grain of sea salt, 1 mm', size: 0.001, aside: 0 },
] as const;

