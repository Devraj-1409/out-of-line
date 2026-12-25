import { clamp, inRing, lerp, type Pt } from '../../geo.ts';

export type CarterData = Record<'north' | 'loop' | 'south' | 'neck' | 'river' | 'lake' | 'road', Pt[]> & { runways: Pt[][] };

/** The bend as people pull it about. Everything is counted in river widths, so it plays the same on every screen. */
export type Bend = { river: Pt; speed: Pt; border: Pt; broken: boolean };
export const atRest = (): Bend => ({ river: [0, 0], speed: [0, 0], border: [0, 0], broken: false });

/** How far the bend can be pulled. */
export const REACH = 4.5;
/** The border keeps up with the river at this many widths a second. */
const KEEPS_UP = 7;
/** Once the river is this far from the border, it has jumped. */
const JUMP = 1.2;
const [PULL, DRAG] = [750, 36];

/** The further you pull, the harder it gets, like a rope. */
export function rope(p: Pt): Pt {
  const d = Math.hypot(...p);
  const k = d ? (REACH * Math.tanh(d / REACH)) / d : 1;
  return [p[0] * k, p[1] * k];
}

const apart = (b: Bend) => Math.hypot(b.river[0] - b.border[0], b.river[1] - b.border[1]);

/** Moves the bend on by dt seconds. The river springs after `to`, and the border creeps after the river. */
export function pull(bend: Bend, to: Pt, dt: number, springy = true): Bend {
  let { river, speed, border } = bend;
  if (springy) {
    speed = speed.map((v, i) => v + (PULL * (to[i] - river[i]) - DRAG * v) * dt) as Pt;
    river = river.map((v, i) => v + speed[i] * dt) as Pt;
  } else [river, speed] = [to, [0, 0]];
  const gap = apart({ ...bend, river, border });
  const k = gap ? clamp((KEEPS_UP * dt) / gap) : 1;
  border = [lerp(border[0], river[0], k), lerp(border[1], river[1], k)];
  const next = { river, speed, border, broken: false };
  return { ...next, broken: apart(next) > JUMP };
}

export const settled = (b: Bend, to: Pt) => apart(b) < 0.004 && Math.hypot(...b.speed) < 0.02 && Math.hypot(b.river[0] - to[0], b.river[1] - to[1]) < 0.004;

/** The piece of Iowa the river left behind: round the loop and back along today's river. */
export const leftBehind = (d: Pick<CarterData, 'loop' | 'neck'>): Pt[] => [...d.loop, ...[...d.neck].reverse().slice(1, -1)];
export const inIowa = (p: Pt, d: Pick<CarterData, 'loop' | 'neck'>) => inRing(p[0], p[1], leftBehind(d));

/** Rounds the corners of a line, starting at most `cut` before each of them. */
export function roundOff(line: Pt[], cut: number): Pt[] {
  return line.flatMap((p, i) => {
    if (!i || i === line.length - 1) return [p];
    const [a, b] = [line[i - 1], line[i + 1]].map((q): Pt => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = Math.min(0.45, cut / d);
      return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
    });
    return Array.from({ length: 9 }, (_, j): Pt => {
      const t = j / 8;
      const on = (k: 0 | 1) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * p[k] + t * t * b[k];
      return [on(0), on(1)];
    });
  });
}
