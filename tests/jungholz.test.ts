import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dist, geodesicKm, inRing, leftSide, lonLatAreaKm2, POINTS, type Pt } from '../src/geo.ts';
import { AT_POINT, borderLine, CLOSEST, onTheGround, sayWidth, THINGS, zoomed, type Shape } from '../src/stories/jungholz/rules.ts';

const shape = JSON.parse(readFileSync(new URL('../src/stories/jungholz/shape.json', import.meta.url), 'utf8')) as Shape;
const ground = onTheGround(shape);
const [W, H] = [1440, 900];
const at: Pt = [980, 540];
const FAR = 7.4;
const levels = Array.from({ length: 25 }, (_, i) => zoomed(FAR, CLOSEST / 800, i / 24));

test('the loop has the size in the land register', () => {
  const area = lonLatAreaKm2(shape.loop);
  assert.ok(Math.abs(area - 7.0586) < 0.05, `land register: 705.86 hectares, measured ${area.toFixed(3)} km²`);
  const round = shape.loop.reduce((s, p, i) => (i ? s + geodesicKm(shape.loop[i - 1], p) : 0), 0);
  assert.ok(Math.abs(round - 14.04) < 0.05, `measured ${round.toFixed(2)} km round`);
});

test('the ridge to the Zinken is as long as the border description says: 268.32 m', () => {
  let along = 0;
  // The marker I Ö stands at the lowest, southernmost bend of the loop.
  const end = ground.back.reduce((best, p, i) => (p[1] > ground.back[best][1] ? i : best), 0);
  for (let i = 1; i <= end; i++) along += dist(ground.back[i - 1], ground.back[i]);
  assert.ok(Math.abs(along - 268.32) < 20, `measured ${along.toFixed(0)} m`);
});

test('the four colours meet like a chessboard at every zoom', () => {
  for (const perPixel of levels) {
    const line = borderLine(ground, { at, perPixel }, 12_000);
    const area = leftSide(line, [W / 2, H / 2]);
    const germany = (dx: number, dy: number) => inRing(at[0] + dx, at[1] + dy, area);
    assert.deepEqual([germany(0, -40), germany(40, 4), germany(6, 60), germany(-40, 60)], [false, true, false, true], `at ${perPixel} m per pixel`);
  }
});

test('the line stays whole, meets itself exactly, and ends off the screen at every zoom', () => {
  for (const perPixel of levels) {
    const line = borderLine(ground, { at, perPixel }, 12_000);
    assert.equal(line.length, POINTS);
    assert.deepEqual(line[AT_POINT], at);
    assert.ok(line.filter((p) => dist(p, at) < 1e-9).length >= 4, 'all four arms start at the point');
    assert.ok(line.every((p) => Number.isFinite(p[0]) && dist(p, at) < 14_100), 'nothing is absurdly far away');
    for (const [x, y] of [line[0], line[POINTS - 1]]) assert.ok(x < -60 || x > W + 60 || y < -60 || y > H + 60);
  }
});

test('zooming in and out again leaves the village as it was', () => {
  const before = JSON.stringify(ground);
  for (const perPixel of [...levels, ...[0.5, 0.3, 0.26, 0.252, 0.249, 0.245, 0.24, 0.235, 0.23, 0.2]]) borderLine(ground, { at, perPixel }, 12_000);
  assert.equal(JSON.stringify(ground), before);
});

test('things come in order of size, and the last one fits the closest view', () => {
  for (let i = 1; i < THINGS.length; i++) assert.ok(THINGS[i].size < THINGS[i - 1].size / 4);
  const last = THINGS[THINGS.length - 1].size / CLOSEST;
  assert.ok(last > 0.1 && last < 0.5);
});

test('widths read well', () => {
  assert.deepEqual([4823, 560, 2.1, 0.25, 0.003].map((m) => sayWidth(m)), ['4.8 km', '560 m', '2.1 m', '25 cm', '3 mm']);
  assert.equal(sayWidth(1, true), '1 metre');
});
