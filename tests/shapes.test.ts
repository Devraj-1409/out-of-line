// Measures the shapes the site actually draws against official figures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, inRing, leftSide, lineLength, lonLatAreaKm2, resample, ringArea, type Pt } from '../src/geo.ts';
import { buildMarket, OFFICIAL_ORDER, type MarketData } from '../src/stories/market/rules.ts';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../src/stories/${name}/shape.json`, import.meta.url), 'utf8'));
const bt = load('bir-tawil') as { trapezoid: Pt[]; line1902: Pt[]; coast: Pt[]; coast22: Pt };
const mk = load('market') as MarketData;
const market = buildMarket(mk);

const within = (actual: number, expected: number, slack: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: measured ${actual.toFixed(1)}, expected ${expected} ± ${slack}`);
const miles = (line: Pt[]) => line.reduce((s, p, i) => (i ? s + geodesicKm(line[i - 1], p) : 0), 0) / 1.609344;

test('Bir Tawil matches the segment lengths in State Department study No. 18', () => {
  const [a, bartazuga, umar, b] = bt.trapezoid;
  within(a[0], 33 + 10 / 60, 0.01, 'start of the 1902 line, degrees east');
  within(miles([a, bartazuga]), 31, 0.6, 'to Jebel Bartazuga, miles');
  within(miles([bartazuga, umar]), 29, 0.6, "to Bir Hesmet 'Umar, miles");
  within(miles([umar, b]), 17, 0.6, 'to the 22nd parallel, miles');
});

test('the rest of the 1902 line matches the study: 15 + 35 + 42 + 17 + 36 miles', () => {
  const start = bt.line1902.findIndex((p) => p[0] === bt.trapezoid[3][0]);
  within(miles(bt.line1902.slice(start)), 145, 2.5, 'miles north of the 22nd parallel');
});

test('the areas printed on the site are the areas of the shapes on the site', () => {
  within(lonLatAreaKm2(bt.trapezoid), 2015, 10, 'Bir Tawil, km²');
  const top = bt.line1902[bt.line1902.length - 1];
  const at = (p: Pt) => bt.coast.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 0.001);
  const [south, north] = [at(bt.coast22), at(top)];
  assert.ok(south >= 0 && north > south, 'the coast passes through both ends of the border lines');
  const halaib = [...bt.line1902.slice(3), ...bt.coast.slice(south, north).reverse()];
  within(lonLatAreaKm2(halaib), 17970, 180, "Hala'ib, km²");
});

test("Märket's border has the official length and swaps equal areas", () => {
  const pts = (keys: string[]) => keys.map((k) => mk.points[k]);
  within(lineLength(pts(OFFICIAL_ORDER)), 466.6, 1, 'border length, metres');
  within(ringArea(pts(['1', '2', '3', '4', '5'])), 3913, 10, 'piece that went to Sweden, m²');
  within(ringArea(pts(['1', '6', '7', '8', '9'])), 3913, 10, 'piece that went to Finland, m²');
});

test('the lighthouse is where the Swedish bill puts it: 35 to 60 metres west of the midpoint', () => {
  const x = mk.lighthouse.slice(1).reduce((s, p) => s + p[0], 0) / (mk.lighthouse.length - 1);
  within(-x, 47.5, 12.5, 'metres west');
});

test('the puzzle rejects the old border and accepts the real one', () => {
  const old = market.judge(market.oldLine);
  assert.deepEqual([old.lighthouse, old.delta, old.solved], ['Sweden', 0, false]);
  const real = market.judge(market.officialLine);
  assert.deepEqual([real.lighthouse, real.tangled, real.solved], ['Finland', false, true], `off by ${real.delta} m²`);
});

test('the untouched handles draw the old border', () => {
  const start = market.judge(market.userLine(market.startHandles()));
  assert.equal(start.delta, 0);
  assert.equal(start.tangled, false);
  assert.equal(start.solved, false);
});

test('the puzzle can be solved with the points people are given', () => {
  const answer: Pt[] = [[-64, 22], [-64, -4], [-6, -4], [55, -16], [55, -52]];
  assert.equal(answer.length, market.startHandles().length);
  assert.equal(market.judge(market.userLine(answer)).solved, true);
});

test('resampling keeps the ends and the length', () => {
  const out = resample(market.officialLine, 900);
  assert.equal(out.length, 900);
  assert.deepEqual([out[0], out[899]], [market.officialLine[0], market.officialLine.at(-1)]);
  within(lineLength(out), lineLength(market.officialLine), 6, 'length after resampling');
});

test('the left-hand colour is always on the left of the line, whichever way it runs', () => {
  const middle: Pt = [500, 400];
  const left = (line: Pt[], at: Pt) => inRing(at[0], at[1], leftSide(line, middle));
  const [above, below, west, east]: Pt[] = [[510, 100], [510, 700], [100, 410], [900, 410]];
  const across: Pt[] = [[-60, 400], [500, 420], [1060, 400]];
  assert.deepEqual([left(across, above), left(across, below)], [true, false], 'left to right: above');
  const up: Pt[] = [[500, 860], [520, 400], [500, -60]];
  assert.deepEqual([left(up, west), left(up, east)], [true, false], 'bottom to top: west');
  // In from the left, round a peninsula, and out on the left again, like the border of the Gambia.
  const round: Pt[] = [[-60, 300], [700, 300], [700, 500], [-60, 500]];
  assert.deepEqual([left(round, [400, 400]), left(round, above), left(round, east), left(round, below)], [false, true, true, true]);
});
