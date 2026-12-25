import type { Pt } from './geo.ts';

export type Area = { x: number; y: number; w: number; h: number };
type Cell = Area & { centre: Pt };

/**
 * Strings several borders together into one line that winds back and forth through an area, coming in from the left edge
 * of the screen and leaving at the side where it ends. `parts` and `shares` go to joinParts; `cells` say where each one is.
 */
export function wind(signs: Pt[][], area: Area, W: number, columns: number, start: number, label = 0) {
  const rows = Math.ceil(signs.length / columns);
  const [w, h] = [area.w / columns, area.h / rows];
  const parts: Pt[][] = [];
  const shares: number[] = [];
  const cells: Cell[] = [];
  let pen: Pt = [-60, start];
  const push = (part: Pt[], share: number) => {
    parts.push(part);
    shares.push(share);
    pen = part[part.length - 1];
  };
  push([pen, [area.x, start]], 20);

  signs.forEach((sign, i) => {
    const row = Math.floor(i / columns);
    const back = row % 2 === 1; // Every other row runs right to left, so the line never has to jump.
    const column = back ? columns - 1 - (i % columns) : i % columns;
    const cell: Cell = { x: area.x + column * w, y: area.y + row * h, w, h, centre: [area.x + (column + 0.5) * w, area.y + row * h + (h - label) / 2] };
    cells.push(cell);

    const [xs, ys] = [sign.map((p) => p[0]), sign.map((p) => p[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min((w * 0.68) / (x1 - x0 || 1), ((h - label) * 0.76) / (y1 - y0 || 1));
    const shape = sign.map((p): Pt => [cell.centre[0] + (p[0] - (x0 + x1) / 2) * k, cell.centre[1] + (p[1] - (y0 + y1) / 2) * k]);
    if (back) shape.reverse();

    const to = shape[0];
    const middle = (pen[0] + to[0]) / 2;
    if (i && i % columns === 0) {
      // Round the bend into the next row.
      const side = back ? area.x + area.w + w * 0.1 : area.x - w * 0.1;
      push(curve(pen, [side, pen[1]], [side, to[1]], to), 34);
    } else push(curve(pen, [middle, pen[1]], [middle, to[1]], to), 24);
    push(shape, 100);
  });

  const out = rows % 2 ? W + 60 : -60;
  const middle = (pen[0] + out) / 2;
  push(curve(pen, [middle, pen[1]], [middle, pen[1]], [out, pen[1]]), 30);
  return { parts, shares, cells };
}

/** A smooth curve from a to d, pulled towards b and c. */
function curve(a: Pt, b: Pt, c: Pt, d: Pt): Pt[] {
  return Array.from({ length: 25 }, (_, i): Pt => {
    const t = i / 24;
    const u = 1 - t;
    const at = (k: 0 | 1) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k];
    return [at(0), at(1)];
  });
}
