import { inRing, lerp, levelCuts, meet, type Pt } from '../../geo.ts';

/** Metres east and north of the rock's official midpoint (border point 1). */
export type MarketData = {
  points: Record<string, Pt>;
  islet: Pt[];
  skerries: Pt[][];
  lighthouse: Pt[];
  buildings: Pt[][];
};

export const OFFICIAL_ORDER = ['11', '2', '3', '4', '5', '1', '6', '7', '8', '9', '12'];
export const HANDLES = 5;
/** How far off an equal swap can be and still count, in m². It is about half a percent of the rock. */
export const TOLERANCE = 200;
const CELL = 1.5;
const FAR = 900;

/** Continues the line out to sea in the direction from the midpoint through p. */
const seaward = (p: Pt): Pt => {
  const d = Math.hypot(...p);
  return [(p[0] / d) * FAR, (p[1] / d) * FAR];
};

export function buildMarket(data: MarketData) {
  const p = data.points;
  const north = seaward(p['11']);
  const south = seaward(p['12']);
  const mid: Pt = [0, 0];

  // Where the old line first touches the rock, coming in from the sea.
  const shore = (from: Pt): Pt => {
    let t = 1;
    for (let i = 1; i < data.islet.length; i++) t = Math.min(t, meet(from, mid, data.islet[i - 1], data.islet[i]) ?? 1);
    return [lerp(from[0], 0, t), lerp(from[1], 0, t)];
  };
  const northShore = shore(north);
  const southShore = shore(south);

  // The squares of a fine grid that lie on the rock. A place is on it when there's an odd number of shores to its right.
  const cells: Pt[] = [];
  for (let y = -130; y < 100; y += CELL) {
    const shores = levelCuts(y, data.islet);
    for (let x = -160; x < 190; x += CELL) if (shores.filter((s) => x < s).length % 2) cells.push([x, y]);
  }

  const finnishLand = (line: Pt[]) => {
    const east: Pt[] = [...line, [9999, line[line.length - 1][1]], [9999, line[0][1]]];
    return { east, area: cells.reduce((n, c) => n + (inRing(c[0], c[1], east) ? 1 : 0), 0) * CELL * CELL };
  };

  const oldLine: Pt[] = [north, northShore, mid, southShore, south];
  const before = finnishLand(oldLine).area;

  return {
    north,
    south,
    oldLine,
    officialLine: [north, ...OFFICIAL_ORDER.map((k) => p[k]), south] as Pt[],
    /** Spread along the old line, with the middle one on the official midpoint, where the old line bends slightly. */
    startHandles: () =>
      Array.from({ length: HANDLES }, (_, i): Pt => {
        const k = (i - (HANDLES - 1) / 2) / ((HANDLES + 1) / 2);
        const end = k < 0 ? northShore : southShore;
        return [end[0] * Math.abs(k), end[1] * Math.abs(k)];
      }),
    userLine: (handles: Pt[]): Pt[] => [north, northShore, ...handles, southShore, south],
    judge(line: Pt[]) {
      const { east, area } = finnishLand(line);
      const corners = data.lighthouse.map((c) => inRing(c[0], c[1], east));
      let tangled = false;
      for (let i = 1; i < line.length; i++)
        for (let j = i + 2; j < line.length; j++) if (meet(line[i - 1], line[i], line[j - 1], line[j]) !== null) tangled = true;
      /** Positive: Finland has gained land. Negative: Sweden has. */
      const delta = Math.round(area - before);
      const lighthouse = corners.every(Boolean) ? 'Finland' : corners.some(Boolean) ? 'both' : 'Sweden';
      const fair = Math.abs(delta) <= TOLERANCE;
      return { delta, lighthouse, tangled, fair, solved: fair && !tangled && lighthouse === 'Finland' } as const;
    },
  };
}
export type Verdict = ReturnType<ReturnType<typeof buildMarket>['judge']>;
