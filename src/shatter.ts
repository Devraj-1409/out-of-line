import { dist, lerp, POINTS, type Pt } from './geo.ts';

/**
 * Breaks the shared line into closed loops, and puts it back together. Every loop grows out of its own stretch of the
 * line: at k = 0 the pieces are the line, at k = 1 they are the loops. Hide the shared line while the pieces are out.
 * `loops` are in screen pixels. The pieces come back in the same order.
 */
export function makeShatter(loops: Pt[][]): (line: Pt[], k: number) => Pt[][] {
  const rings = loops.map(orient);
  const lengths = rings.map((r) => r.reduce((s, p, i) => (i ? s + dist(r[i - 1], p) : 0), 0));
  // Longer loops get a longer stretch of the line, but not so much that the small ones get nothing.
  const weights = lengths.map((l) => Math.sqrt(l) + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const middle = (r: Pt[]) => r.reduce((s, p) => s + p[0], 0) / r.length;
  const order = rings.map((_, i) => i).sort((a, b) => middle(rings[a]) - middle(rings[b]));

  let used = 0;
  const pieces: { on: number; to: Pt }[][] = [];
  for (const i of order) {
    const from = (used / total) * (POINTS - 1);
    const to = ((used += weights[i]) / total) * (POINTS - 1);
    // Every corner of the loop, plus enough points between them to follow the line's own bends.
    const gap = lengths[i] / Math.max(4, to - from);
    const piece: { on: number; to: Pt }[] = [];
    let along = 0;
    rings[i].forEach((p, j) => {
      const before = rings[i][j - 1] ?? p;
      const d = dist(before, p);
      const parts = Math.max(1, Math.ceil(d / gap));
      for (let q = j ? 1 : parts; q <= parts; q++) {
        const share = (along + (d * q) / parts) / (lengths[i] || 1);
        piece.push({ on: lerp(from, to, share), to: [lerp(before[0], p[0], q / parts), lerp(before[1], p[1], q / parts)] });
      }
      along += d;
    });
    pieces[i] = piece;
  }

  return (line, k) =>
    pieces.map((piece) =>
      piece.map(({ on, to }): Pt => {
        const i = Math.min(Math.floor(on), POINTS - 2);
        const f = on - i;
        return [lerp(lerp(line[i][0], line[i + 1][0], f), to[0], k), lerp(lerp(line[i][1], line[i + 1][1], f), to[1], k)];
      }),
    );
}

/** Starts a loop at its lowest point and runs it up the left side first, the way a line drawn left to right curls up. */
function orient(loop: Pt[]): Pt[] {
  let r = loop.length > 1 && dist(loop[0], loop[loop.length - 1]) < 1e-9 ? loop.slice(0, -1) : [...loop];
  const area = r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0);
  if (area < 0) r = r.reverse();
  const low = r.reduce((best, p, i) => (p[1] > r[best][1] ? i : best), 0);
  return [...r.slice(low), ...r.slice(0, low), r[low]];
}
