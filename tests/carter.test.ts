import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, lonLatAreaKm2, resample, type Pt } from '../src/geo.ts';
import { atRest, inIowa, leftBehind, pull, REACH, rope, settled, type CarterData } from '../src/stories/carter/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/carter/shape.json', import.meta.url), 'utf8')) as CarterData;
const within = (actual: number, expected: number, slack: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: measured ${actual.toFixed(3)}, expected ${expected} ± ${slack}`);

test('the river left about 1,300 acres of Iowa behind', () => {
  within(lonLatAreaKm2(leftBehind(D)), 1300 * 0.00404686, 0.5, 'km² inside the loop');
});

test('the road to the airport starts in Nebraska, crosses 750 metres of Iowa once, and ends in Nebraska', () => {
  const road = resample([...D.road].reverse(), 4000);
  const there = road.map((p) => inIowa(p, D));
  assert.equal(there[0], false);
  assert.equal(there.at(-1), false);
  assert.equal(there.filter((v, i) => i && v !== there[i - 1]).length, 2, 'state line crossings');
  const km = road.reduce((sum, p, i) => sum + (i && there[i] ? geodesicKm(road[i - 1], p) : 0), 0);
  within(km, 0.75, 0.06, 'km of road in Iowa');
});

/** Drags the bend 4 river widths to the west in `seconds`, then holds it there for two seconds. */
function drag(seconds: number, springy = true) {
  let bend = atRest();
  let to: Pt = [0, 0];
  for (let t = 0; t < seconds + 2 && !bend.broken; t += 1 / 240) bend = pull(bend, (to = rope([-4 * Math.min(1, t / seconds), 0])), 1 / 240, springy);
  return { bend, to };
}

test('a gentle pull takes the border along', () => {
  for (const springy of [true, false]) {
    const { bend, to } = drag(0.8, springy);
    assert.equal(bend.broken, false);
    assert.ok(settled(bend, to));
    within(bend.border[0], to[0], 0.01, 'border, river widths');
  }
});

test('a yank breaks the river loose and leaves the border behind', () => {
  for (const springy of [true, false]) {
    const { bend } = drag(0.1, springy);
    assert.equal(bend.broken, true);
    assert.ok(Math.abs(bend.border[0]) < Math.abs(bend.river[0]) - 1);
  }
});

test('nobody can pull the bend further than it reaches', () => within(Math.hypot(...rope([300, 400])), REACH, 0.001, 'river widths'));
