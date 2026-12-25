import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, inRing, lonLatAreaKm2, type Pt } from '../src/geo.ts';
import { across, away, flagAfter, hook, newFlag, oldFlag, sayVisit, spread, SWAP, turnOf, VISIT } from '../src/stories/hans/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/hans/shape.json', import.meta.url), 'utf8')) as Record<'island' | 'land' | 'south' | 'north' | 'canada' | 'greenland', Pt[]>;
const long = (l: Pt[]) => l.reduce((s, p, i) => (i ? s + geodesicKm(l[i - 1], p) : 0), 0);
const nearest = (l: Pt[]) => Math.min(...l.map((p) => Math.min(...D.island.map((q) => geodesicKm(p, q)))));

test('the island is about 1.2 km², and the border across it about 1.2 km', () => {
  assert.ok(Math.abs(lonLatAreaKm2(D.island) - 1.19) < 0.02, `measured ${lonLatAreaKm2(D.island)}`);
  assert.ok(Math.abs(long(D.land) - 1.232) < 0.01, `measured ${long(D.land)}`);
});

test('it lies about halfway: 17.6 km from Canada and 16.6 km from Greenland', () => {
  assert.ok(Math.abs(nearest(D.canada) - 17.6) < 0.2, `measured ${nearest(D.canada)}`);
  assert.ok(Math.abs(nearest(D.greenland) - 16.6) < 0.2, `measured ${nearest(D.greenland)}`);
});

test('the line up the strait meets the island at both ends of the border on land, and the border stays on the island', () => {
  assert.ok(geodesicKm(D.south[D.south.length - 1], D.land[0]) < 0.01);
  assert.ok(geodesicKm(D.north[0], D.land[D.land.length - 1]) < 0.01);
  for (const [x, y] of D.land.slice(1, -1)) assert.ok(inRing(x, y, D.island));
});

test('the west goes to Canada and the east to Greenland', () => {
  const s = D.island.reduce((best, p, i) => (geodesicKm(p, D.land[0]) < geodesicKm(D.island[best], D.land[0]) ? i : best), 0);
  const east = lonLatAreaKm2([...D.island.slice(0, s + 1), ...D.land]);
  const west = lonLatAreaKm2([...D.island.slice(s), ...[...D.land].reverse()]);
  assert.ok(Math.abs(west - 0.517) < 0.01 && Math.abs(east - 0.676) < 0.01, `measured ${west} and ${east}`);
  assert.ok(D.canada.every(([lon], i) => i > 200 || lon < -66.4));
});

test('Denmark goes first, and then they take turns', () => {
  assert.equal(flagAfter(0), null);
  assert.deepEqual([0, 1, 2, 3].map(turnOf), ['gl', 'ca', 'gl', 'ca']);
  assert.deepEqual([1, 2, 3, 4].map(flagAfter), ['gl', 'ca', 'gl', 'ca']);
  assert.equal(sayVisit(0), '');
  assert.match(sayVisit(3), /^Denmark again\. That makes 3 flags/);
  assert.match(sayVisit(4), /^Canada again/);
});

test('the helicopter comes, swaps the bottles and leaves', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);
  for (const p of [0, 1]) near(away(p), 1);
  for (const p of [VISIT.there, SWAP, VISIT.up]) near(away(p), 0);
  near(hook(VISIT.down), 1);
  near(hook(VISIT.over), 1);
  for (const p of [0, VISIT.there, VISIT.up, 1]) near(hook(p), 0);
  near(across(VISIT.down), 0);
  near(across(VISIT.over), 1);
  // Never two flags on one pole.
  for (let p = 0; p <= 1; p += 0.01) assert.ok(oldFlag(p) < 1e-9 || newFlag(p) < 1e-9);
  near(spread(1), 1);
});
