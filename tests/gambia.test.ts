import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dist, geodesicKm, lonLatAreaKm2, nearestOnRing, resample, type Pt } from '../src/geo.ts';
import { buildVoyage, fromKm, REACH, toKm } from '../src/stories/gambia/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/gambia/shape.json', import.meta.url), 'utf8')) as { border: Pt[]; coast: Pt[]; river: Pt[] };
const voyage = buildVoyage(D.river);
const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

test('sailing the river with a 10 km ring draws the real border upriver', () => {
  const ring = voyage.swept(voyage.length);
  const real = resample(D.border.slice(9, 188).map(toKm), 1000);
  const off = real.map((p) => dist(p, nearestOnRing(p, [...ring, ring[0]])));
  const m = median(off);
  const close = off.filter((d) => d < 2).length / off.length;
  assert.ok(m < 1, `half the border is ${m.toFixed(2)} km or less from the swept edge`);
  assert.ok(close > 0.75, `${(close * 100).toFixed(0)}% lies within 2 km`);
});

test('before the boat leaves, the swept shape is one 10 km circle', () => {
  const ring = voyage.swept(0);
  for (const p of ring) assert.ok(Math.abs(dist(p, voyage.at(0)) - REACH) < 0.1);
});

test('the swept edge is one piece all the way, and never jumps', () => {
  for (let s = 0; s <= voyage.length; s += 15) {
    const ring = voyage.swept(s);
    ring.forEach((p, i) => assert.ok(dist(p, ring[(i + 1) % ring.length]) < 1.5, `gap at ${s} km`));
  }
});

test('the straight parts follow the parallels of the agreement', () => {
  assert.ok(Math.abs(D.border[4][1] - 13.6) < 0.01);
  assert.ok(Math.abs(D.border[204][1] - (13 + 10 / 60)) < 0.01);
});

test('the country has its official area, and km go back to degrees', () => {
  const near = (p: Pt) => D.coast.reduce((m, c, i) => (geodesicKm(c, p) < geodesicKm(D.coast[m], p) ? i : m), 0);
  const [n, s] = [near(D.border[0]), near(D.border[D.border.length - 1])];
  const area = lonLatAreaKm2([...D.border, ...D.coast.slice(n, s + 1).reverse()]);
  assert.ok(area > 10_500 && area < 11_600, `${area.toFixed(0)} km²`);
  const p: Pt = [-14.2, 13.5];
  assert.ok(geodesicKm(fromKm(toKm(p)), p) < 1e-6);
});
