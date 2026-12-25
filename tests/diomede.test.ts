import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, type Pt } from '../src/geo.ts';
import { BIG, clockIn, hoursAhead, LITTLE, stepOver } from '../src/stories/diomede/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/diomede/shape.json', import.meta.url), 'utf8')) as { big: Pt[]; little: Pt[]; meridian: number; closest: [Pt, Pt] };
const within = (actual: number, expected: number, slack: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: measured ${actual.toFixed(3)}, expected ${expected} ± ${slack}`);

test('the islands are as far apart as NASA (3.8 km) and the Russian border guards (3.75 km) say', () => {
  within(geodesicKm(...D.closest), 3.775, 0.075, 'shortest crossing, km');
  const shortest = Math.min(...D.big.flatMap((a) => D.little.map((b) => geodesicKm(a, b))));
  within(geodesicKm(...D.closest), shortest, 0.02, 'no two shore points are closer, km');
});

test('the border is the meridian of the 1990 agreement, with one island on each side', () => {
  within(D.meridian, -(168 + 58 / 60 + 37 / 3600), 0.00001, 'degrees east');
  assert.ok(D.big.every((p) => p[0] < D.meridian), 'all of Big Diomede is west of the line');
  assert.ok(D.little.every((p) => p[0] > D.meridian), 'all of Little Diomede is east of the line');
});

test('Big Diomede is 21 hours ahead in winter and 20 in the American summer', () => {
  assert.equal(hoursAhead(Date.UTC(2026, 11, 25, 12)), 21);
  assert.equal(hoursAhead(Date.UTC(2026, 6, 1, 12)), 20);
});

test('stepping over the line changes the day, except just after midnight in Alaska', () => {
  const noon = Date.UTC(2026, 11, 25, 21); // 12:00 on Friday in Alaska
  assert.deepEqual([clockIn(LITTLE, noon).weekday, clockIn(LITTLE, noon).time], ['Friday', '12:00']);
  assert.deepEqual([clockIn(BIG, noon).weekday, clockIn(BIG, noon).time], ['Saturday', '09:00']);
  assert.match(stepOver(noon, true), /^It's tomorrow here.*21 hours/);
  assert.equal(stepOver(noon, false), 'Back to yesterday.');
  const night = Date.UTC(2026, 11, 25, 10); // 01:00 in Alaska, 22:00 the same day on Big Diomede
  assert.equal(clockIn(LITTLE, night).date, clockIn(BIG, night).date);
  assert.doesNotMatch(stepOver(night, true), /It's tomorrow/);
  assert.doesNotMatch(stepOver(night, false), /yesterday/);
});
