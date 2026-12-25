import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, inRing, lonLatAreaKm2, type Pt } from '../src/geo.ts';
import { dateOf, dayOf, inCharge, YEAR } from '../src/stories/pheasant/rules.ts';

const shape = JSON.parse(readFileSync(new URL('../src/stories/pheasant/shape.json', import.meta.url), 'utf8')) as Record<'north' | 'south' | 'island', Pt[]>;

test('the island is as long and as big as the official figures say', () => {
  const long = Math.max(...shape.island.flatMap((a) => shape.island.map((b) => geodesicKm(a, b) * 1000)));
  // Basque Government: 214 m long.
  assert.ok(Math.abs(long - 214) < 8, `length ${long.toFixed(0)} m`);
  // Basque Government: 5,600 m². French Foreign Ministry: 6,820 m².
  const area = lonLatAreaKm2(shape.island) * 1e6;
  assert.ok(area > 5600 && area < 6820, `area ${area.toFixed(0)} m²`);
});

test('the two branches of the border start and end together, with the island between them', () => {
  const { north, south, island } = shape;
  assert.deepEqual([north[0], north.at(-1)], [south[0], south.at(-1)]);
  const between: Pt[] = [...north, ...[...south].reverse()];
  const middle: Pt = [-1.7655, 43.3428];
  assert.ok(inRing(...middle, between) && inRing(...middle, island));
});

test('France and Spain change over on 1 February and 1 August, and at no other time', () => {
  const changes = Array.from({ length: YEAR }, (_, d) => d).filter((d) => inCharge(d) !== inCharge((d + YEAR - 1) % YEAR));
  assert.deepEqual(changes.map(dateOf), ['1 February', '1 August']);
  assert.equal(inCharge(dayOf(new Date(2026, 0, 31))), 'France');
  assert.equal(inCharge(dayOf(new Date(2026, 1, 1))), 'Spain');
  assert.equal(inCharge(dayOf(new Date(2026, 6, 31))), 'Spain');
  assert.equal(inCharge(dayOf(new Date(2026, 11, 25))), 'France');
});

test('every real date has its place, also on 29 February', () => {
  assert.equal(dateOf(dayOf(new Date(2026, 11, 31))), '31 December');
  assert.equal(dateOf(dayOf(new Date(2028, 1, 29))), '28 February');
  assert.equal(dateOf(dayOf(new Date(2028, 2, 1))), '1 March');
});
