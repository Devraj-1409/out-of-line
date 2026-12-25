import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setPace, siteTime } from '../src/clock.ts';

const stories = new URL('../src/stories/', import.meta.url);
const texts = readdirSync(stories, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [d.name, readFileSync(new URL(`${d.name}/text.html`, stories), 'utf8')] as const);

test('every step with something to play with tells Play what to do', () => {
  for (const [, html] of texts)
    for (const [tag] of html.matchAll(/<section class="step play"[^>]*>/g)) assert.match(tag, /data-auto="[^"]+"/, tag);
});

test('Play only presses and slides things on its own card, as far as they go', () => {
  for (const [story, html] of texts)
    for (const [step, id, moves] of html.matchAll(/<section class="step[^>]*id="([^"]+)" data-auto="([^"]+)">[^]*?<\/section>/g))
      for (const move of moves.split(',')) {
        const [, target, value] = move.trim().match(/^([\w-]+)(?:=(\d+))? \d+(?:\.\d+)?s$/) ?? assert.fail(`${story}: can't read "${move}"`);
        const tag = target === id ? '' : step.match(new RegExp(`<(?:button|input)[^>]*id="${target}"[^>]*>`))?.[0] ?? assert.fail(`${story}: no ${target} on ${id}`);
        assert.equal(tag.startsWith('<input'), value !== undefined, `${story}: ${move}`);
        if (value !== undefined) assert.ok(+value >= +tag.match(/min="(\d+)"/)![1] && +value <= +tag.match(/max="(\d+)"/)![1], `${story}: ${move}`);
      }
});

test('at double speed the clock runs twice as fast, and changing speed never makes it jump', () => {
  const before = siteTime();
  setPace(2);
  const later = performance.now() + 1000;
  assert.ok(Math.abs(siteTime() - before) < 50);
  assert.ok(Math.abs(siteTime(later + 100) - siteTime(later) - 200) < 1e-6);
  setPace(1);
  assert.ok(Math.abs(siteTime(later + 1100) - siteTime(later + 1000) - 100) < 1e-6);
});

test('everything that moves in a story goes by that clock, so it speeds up with Play', () => {
  for (const [name] of texts) assert.doesNotMatch(readFileSync(new URL(`${name}/story.ts`, stories), 'utf8'), /performance\.now|requestAnimationFrame/, name);
});
