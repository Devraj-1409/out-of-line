// Measures the enclaves the site draws against official figures, and checks the way out of the jute field.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lonLatAreaKm2, type Pt } from '../src/geo.ts';
import { allLoops, between, clip, crossings, DASIAR, ownerAt, WALK, type Shape } from '../src/stories/cooch/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/cooch/shape.json', import.meta.url), 'utf8')) as Shape;
const loops = allLoops(D);
const within = (actual: number, expected: number, share: number, what: string) =>
  assert.ok(Math.abs(actual / expected - 1) <= share, `${what}: measured ${actual.toFixed(3)}, expected ${expected} within ${share * 100}%`);

test('the map draws 191 pieces, 100 of India and 91 of Bangladesh', () => {
  assert.equal(loops.length, 191);
  assert.equal(loops.filter((l) => l.o === 'in').length, 100);
  assert.deepEqual([0, 1, 2].map((d) => loops.filter((l) => l.d === d).length), [166, 24, 1]);
});

test('pieces have about the official size', () => {
  within(lonLatAreaKm2(D.loops[DASIAR].r), 6.65, 0.06, 'Dasiar Chhara, km²');
  within(lonLatAreaKm2(D.loops[D.dahagram].r), 18.7, 0.02, 'Dahagram-Angarpota, km²');
  within(lonLatAreaKm2(D.nest[2].r), 25.96, 0.07, 'the enclave around the nest, km²');
  within(lonLatAreaKm2(D.nest[1].r), 0.4491, 0.07, 'the Bangladeshi ring, km²');
  // Drawn 0.85 hectares, 0.69 on paper: at this size a few metres make all the difference.
  within(lonLatAreaKm2(D.nest[0].r), 0.0069, 0.25, 'the jute field, km²');
});

test('walking out of the field changes the country every time, one border at a time', () => {
  assert.deepEqual(WALK.map((p) => ownerAt(p, loops, 'bd')), ['in', 'bd', 'in', 'bd']);
  WALK.slice(1).forEach((p, i) => assert.equal(crossings(WALK[i], p, loops), 1));
});

test('the camera starts and ends where it should, and zooms evenly', () => {
  const [a, b] = [{ c: [0, 0] as Pt, k: 1 }, { c: [100, 50] as Pt, k: 1e4 }];
  assert.deepEqual([between(a, b, 0), between(a, b, 1)], [a, b]);
  assert.ok(Math.abs(between(a, b, 0.5).k - 100) < 1e-6);
});

test('cutting a shape at the edges of the screen keeps what is on it', () => {
  const huge: Pt[] = [[-1e6, -1e6], [1e6, -1e6], [1e6, 1e6], [-1e6, 1e6]];
  assert.deepEqual(clip(huge, 0, 0, 10, 10).map(String).sort(), ['0,0', '0,10', '10,0', '10,10']);
  assert.equal(clip([[20, 20], [30, 20], [30, 30]], 0, 0, 10, 10).length, 0);
});
