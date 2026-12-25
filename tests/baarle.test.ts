import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geodesicKm, inRing, lonLatAreaKm2, type Pt } from '../src/geo.ts';
import { DOOR, sideOf, WALL, windowsBeside } from '../src/stories/baarle/rules.ts';

const D = JSON.parse(readFileSync(new URL('../src/stories/baarle/shape.json', import.meta.url), 'utf8')) as {
  border: Pt[];
  belgium: Pt[][];
  netherlands: { in: number; ring: Pt[] }[];
};

test('there are thirty pieces: 22 Belgian, 7 Dutch inside those, 1 Dutch in Belgium itself', () => {
  assert.equal(D.belgium.length, 22);
  assert.equal(D.netherlands.filter((n) => n.in >= 0).length, 7);
  assert.equal(D.netherlands.filter((n) => n.in === -1).length, 1);
});

test('every Dutch piece lies inside the Belgian piece it belongs to', () => {
  for (const { in: home, ring } of D.netherlands)
    if (home >= 0) {
      const [x, y] = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
      assert.ok(inRing(x, y, D.belgium[home]));
    }
});

test('the biggest Belgian piece is about 1.5 km², and they come biggest first', () => {
  const areas = D.belgium.map(lonLatAreaKm2);
  console.log('areas in hectares', areas.map((a) => (a * 100).toFixed(2)).join(' '));
  console.log('Dutch, hectares', D.netherlands.map((n) => (lonLatAreaKm2(n.ring) * 100).toFixed(2)).join(' '));
  // The official 1,536,448 m² leaves out the Dutch pieces inside.
  const holes = D.netherlands.filter((n) => n.in === 0).map((n) => lonLatAreaKm2(n.ring));
  assert.equal(holes.length, 6);
  const own = areas[0] - holes.reduce((s, a) => s + a, 0);
  assert.ok(Math.abs(own - 1.536448) < 0.02, `measured ${own}`);
  assert.ok(areas.every((a, i) => !i || a <= areas[i - 1] * 1.001));
});

test('the village is a few kilometres north of the ordinary border', () => {
  const km = Math.min(...D.border.map((p) => geodesicKm(p, [4.93, 51.4425])));
  console.log('km from the border', km.toFixed(2));
  assert.ok(km > 3 && km < 5.5, `measured ${km}`);
});

test('a house belongs where its door is, and to both only when the border runs through the door', () => {
  assert.deepEqual([-120, -DOOR, -DOOR + 1, 0, DOOR - 1, DOOR, 120].map(sideOf), ['nl', 'nl', 'both', 'both', 'both', 'be', 'be']);
});

test('the windows never overlap the door, the number plates or the edge of the wall', () => {
  for (let door = -120; door <= 120; door += 5) {
    const [left, right] = windowsBeside(door, 50);
    if (left.width) assert.ok(left.x - left.width / 2 >= -WALL && left.x + left.width / 2 <= door - DOOR - 50 + 1e-9);
    if (right.width) assert.ok(right.x + right.width / 2 <= WALL && right.x - right.width / 2 >= door + DOOR + 50 - 1e-9);
  }
});
