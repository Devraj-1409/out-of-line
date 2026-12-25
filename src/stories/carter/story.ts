import './style.css';
import { clamp, dist, joinParts, lerp, lineLength, resample, toPath, type Pt } from '../../geo.ts';
import { makeGrip } from '../../grip.ts';
import { fitMap, type Box } from '../../map.ts';
import { byId, calm, el, fade, set, show, tween, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { atRest, inIowa, pull, rope, roundOff, settled, type CarterData } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as CarterData;
const up = (line: Pt[]) => [...line].reverse();
/** The state line from the bottom of the screen to the top, in degrees. Every step looks at the same points. */
const LINE = joinParts([up(D.south), up(D.loop), up(D.north)], [24, 50, 40]);
/** The river is about 200 metres wide. This is that in degrees of latitude. */
const WIDE = 200 / 111_195;
const SQUASH = Math.cos((41.285 * Math.PI) / 180);
/** Where people take hold of the old bend, and how far around it the pull is felt. */
const HOLD: Pt = [-95.92906, 41.2954];
const FELT = 0.0105;
/** The old river ran round the loop. It has rounder corners than the line the lawyers drew down the middle of it. */
const OLD_BED = resample(roundOff(D.loop, WIDE * 0.95), 260);

/** The drive starts downtown and stops at the terminal. */
const TERMINAL = D.road.findIndex((p) => p[1] < 41.2995);
const DRIVE = resample(up(D.road.slice(TERMINAL)), 600);
const iowa = DRIVE.map((p) => inIowa(p, D));
const [ENTER, LEAVE] = [iowa.indexOf(true) / 599, iowa.lastIndexOf(true) / 599];
const DRIVE_MS = 11_000;

const NUDGES: Pt[] = [[-2.3, -0.9], [1.6, 1.2], [-1.2, -2.4], [0, 0]];

export const create: CreateStory = ({ under, over, defs, redraw }) => {
  type Map = { at: (p: Pt) => Pt; size: number };
  let maps: Map[] = [];
  let lines: Pt[][] = [];
  let view: View;
  let now = 0;

  // Today's river and lake.
  const today = el('g', {}, under);
  const river = water(today, 'shallows');
  const riverBank = el('path', { class: 'coast' }, today);
  const pond = el('g', {}, under);
  const lake = water(pond, 'shallows');
  const lakeShore = el('path', { class: 'coast' }, pond);

  // The river before 1877, drawn with a wide brush: the stretches that never moved, the loop, and the way through the neck.
  const makeMask = (id: string) => {
    const node = el('mask', { id, maskUnits: 'userSpaceOnUse', x: -100, y: -100 }, defs);
    return { node, all: el('rect', { class: 'carter-keep', x: -100, y: -100 }, node) };
  };
  const bankMask = makeMask('carter-bank-mask');
  const ghostMask = makeMask('carter-ghost-mask');
  const streamMask = makeMask('carter-stream-mask');
  const before = el('g', {}, under);
  const brush = (parent: Element, attrs: Record<string, string | number>) =>
    ['rest', 'loop', 'neck'].map(() => el('path', attrs, parent));
  const brushes = [
    { extra: 0, paths: brush(el('g', { opacity: 0.55 }, before), { class: 'carter-river carter-water' }) },
    { extra: 0, paths: brush(before, { class: 'carter-river', stroke: 'url(#waves)' }) },
    { extra: 0, paths: brush(bankMask.node, { class: 'carter-river carter-cut' }) },
    { extra: 2.8, paths: brush(el('g', { mask: 'url(#carter-bank-mask)' }, before), { class: 'carter-river carter-bank' }) },
  ];
  const stream = el('path', { class: 'carter-stream' }, el('g', { mask: 'url(#carter-stream-mask)' }, before));
  const streamCut = el('path', { class: 'carter-river carter-cut' }, streamMask.node);
  const ghost = el('path', { class: 'carter-ghost' }, el('g', { mask: 'url(#carter-ghost-mask)' }, under));
  const ghostCut = el('path', { class: 'carter-river carter-cut' }, ghostMask.node);
  const ghostWater = el('path', { class: 'carter-cut-out' }, ghostMask.node);

  // The airport and the road to it.
  const airport = el('g', {}, under);
  const strips = ['carter-edge', 'carter-top', 'carter-dash'].map((cls) => el('path', { class: cls }, airport));
  set(strips[0], { 'stroke-width': 15 });
  set(strips[1], { 'stroke-width': 10.5 });
  const road = ['carter-edge', 'carter-top'].map((cls) => el('path', { class: cls }, airport));
  set(road[0], { 'stroke-width': 9 });
  set(road[1], { 'stroke-width': 5 });
  const plane = el('g', {}, over);
  el('path', { class: 'carter-draw', d: 'M0-23c3 0 4.500 4 4.500 8v7l19 11v5l-19-5v11l6 5v4L0 20l-10.500 3v-4l6-5V3l-19 5V3l19-11v-7c0-4 1.500-8 4.500-8Z' }, plane);

  // Names. Each belongs to some of the steps.
  const names = el('g', {}, over);
  type Label = { node: SVGTextElement; step: number; wide: Pt; phone: Pt | null };
  const labels: Label[] = [];
  const label = (step: number, cls: string, text: string, wide: Pt, phone: Pt | null = wide) =>
    labels.push({ node: el('text', { class: cls }, names, text), step, wide, phone });
  label(0, 'country', 'Nebraska', [-95.9445, 41.305], [-95.8945, 41.301]);
  label(0, 'country', 'Iowa', [-95.888, 41.262], [-95.897, 41.265]);
  label(0, 'place', 'Omaha', [-95.944, 41.27], [-95.9375, 41.272]);
  label(0, 'place', 'Carter Lake', [-95.917, 41.2895]);
  label(1, 'country', 'Nebraska', [-95.9425, 41.28], [-95.8955, 41.3]);
  label(1, 'country', 'Iowa', [-95.917, 41.289]);
  label(1, 'water', 'Missouri River', [-95.893, 41.2705], null);
  label(2, 'country', 'Iowa', [-95.917, 41.289]);
  label(2, 'country', 'Nebraska', [-95.9425, 41.28], [-95.8955, 41.3]);
  label(2, 'water', 'old river', [-95.9015, 41.2828], [-95.9, 41.2828]);
  label(2, 'water', 'new river', [-95.9085, 41.2695], [-95.905, 41.2692]);
  label(3, 'place', 'Downtown Omaha', [-95.9335, 41.2665], null);
  label(3, 'place', 'Airport', [-95.8885, 41.2893], [-95.8915, 41.2878]);

  // The town: three houses and a tree.
  const town = el('g', {}, over);
  const house = (x: number, y: number, w: number) => {
    const g = el('g', { transform: `translate(${x} ${y})` }, town);
    el('path', { class: 'carter-draw', d: `M${-w} 0v${-w * 0.95}L0 ${-w * 1.85}L${w} ${-w * 0.95}V0Z` }, g);
    el('path', { class: 'carter-ink', d: `M${-w * 0.22} 0v${-w * 0.62}h${w * 0.44}V0Z` }, g);
  };
  house(-27, 0, 11);
  house(2, 4, 14);
  el('path', { class: 'carter-draw', d: 'M29 4v-12' }, town);
  el('circle', { class: 'carter-draw', cx: 29, cy: -15, r: 8.5 }, town);

  const car = el('g', {}, over);
  const carBody = el('g', {}, car);
  el('path', { class: 'carter-draw', d: 'M-25-6v-8q0-4 5-4l6-1 6-9q1.500-2 4-2h8q3 0 5 2.500l6 8.500 7 1.500q4 1 4 5v6.500Z' }, carBody);
  el('path', { class: 'carter-ink', d: 'M-9.500-18.500l4.500-7h5.500v7ZM3.500-18.500v-7h2q1.500 0 2.500 1.200l4 5.800Z' }, carBody);
  for (const x of [-14, 14]) {
    el('circle', { class: 'carter-ink', cx: x, cy: -5.5, r: 6.5 }, carBody);
    el('circle', { class: 'fill-a', cx: x, cy: -5.5, r: 2.2 }, carBody);
  }
  const post = el('g', {}, car);
  el('path', { class: 'carter-draw', d: 'M0-36v-12' }, post);
  const board = el('g', {}, post);
  el('rect', { class: 'carter-draw', x: -52, y: -80, width: 104, height: 32, rx: 5 }, board);
  const boardText = el('text', { class: 'place', y: -58 }, board, 'Nebraska');

  // Playing with the river.
  let bend = atRest();
  let pulled: Pt = [0, 0];
  let flood = 0;
  let running = false;
  let flow = 0;
  /** How fast the water is running, from 0 to 1. The streaks in it only show while it does. */
  let rush = 0;
  let nudges = 0;
  let slow: { from: Pt; to: Pt; start: number } | null = null;
  let grabbed = false;
  const [nudge, floodButton, reset] = ['carter-nudge', 'carter-flood', 'carter-reset'].map((id) => byId<HTMLButtonElement>(id));
  const result = byId('carter-result');
  const say = (text: string) => result.textContent !== text && (result.textContent = text);

  function jump() {
    slow = null;
    grabbed = false;
    bend = { ...bend, broken: true };
    if (document.activeElement === floodButton || document.activeElement === nudge || document.activeElement === grip.node) reset.focus({ preventScroll: true });
    nudge.disabled = floodButton.disabled = true;
    say('The river jumped and the border stayed. Lawyers call it avulsion, and it happened here in 1877.');
    const round = bend;
    tween(0, 1, 2200, (v) => {
      if (bend !== round) return;
      // At an even pace: first the new channel, then the old one runs dry.
      flood = 1 - Math.cbrt(1 - v);
      rush = 1 - flood;
      flow += 3;
      redraw();
    });
  }

  function run() {
    if (running) return;
    running = true;
    let last = performance.now();
    const tick = (time: number) => {
      if (bend.broken) return void (running = false);
      let dt = Math.min(0.05, Math.max(0, time - last) / 1000);
      last = time;
      if (slow) {
        const k = clamp((time - slow.start) / 1100);
        const s = k * k * (3 - 2 * k);
        pulled = [lerp(slow.from[0], slow.to[0], s), lerp(slow.from[1], slow.to[1], s)];
        if (k >= 1) slow = null;
      }
      flow += dt * 110;
      rush = Math.min(1, rush + dt * 5);
      for (; dt > 0 && !bend.broken; dt -= 1 / 240) bend = pull(bend, pulled, Math.min(dt, 1 / 240), !calm.matches);
      redraw();
      if (bend.broken) {
        running = false;
        return jump();
      }
      if (!slow && !grabbed && settled(bend, pulled)) {
        running = false;
        tween(rush, 0, 500, (v) => {
          if (running) return;
          rush = v;
          flow += v;
          redraw();
        });
        if (Math.hypot(...bend.border) > 0.15 || nudges) say('The border came with you. Lawyers call it accretion.');
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const wide = () => maps[1].size * WIDE;
  const grip = makeGrip(
    over,
    'The river bend. Use the arrow keys to move it.',
    (to) => {
      if (bend.broken) return;
      const from = maps[1].at(HOLD);
      const w = wide();
      slow = null;
      grabbed = true;
      pulled = rope([(to[0] - from[0]) / w, (to[1] - from[1]) / w]);
      run();
    },
    () => (grabbed = false),
  );
  nudge.addEventListener('click', () => {
    if (bend.broken) return;
    slow = { from: pulled, to: NUDGES[nudges++ % NUDGES.length], start: performance.now() };
    if (calm.matches) {
      pulled = slow.to;
      bend = { ...atRest(), river: pulled, border: pulled };
      slow = null;
    }
    run();
  });
  floodButton.addEventListener('click', () => bend.broken || jump());
  reset.addEventListener('click', () => {
    slow = null;
    grabbed = false;
    nudges = 0;
    nudge.disabled = floodButton.disabled = false;
    say('');
    const [from, wet] = [bend, flood];
    const next = (bend = atRest());
    pulled = [0, 0];
    // The river goes back the way it came.
    tween(1, 0, 600, (v) => {
      if (bend.broken) return;
      flood = wet * v;
      // Someone may have taken hold of it again already.
      if (bend === next) Object.assign(next, { border: [from.border[0] * v, from.border[1] * v], river: [from.river[0] * v, from.river[1] * v] });
      redraw();
    });
  });

  // Play starts with the river in its old place.
  byId('carter-river').addEventListener('auto', () => result.textContent && reset.click());

  // The drive.
  let along = 0;
  let heading: 1 | -1 = 1;
  let driving = false;
  let arrived = false;
  let takeOff = 0;
  const again = byId<HTMLButtonElement>('carter-again');
  function drive(to: 1 | -1) {
    heading = to;
    again.textContent = to > 0 ? 'Drive back' : 'Drive to the airport';
    if (calm.matches) {
      along = to > 0 ? 1 : 0;
      return redraw();
    }
    if (driving) return;
    driving = true;
    let last = performance.now();
    const tick = (time: number) => {
      const dt = Math.min(50, Math.max(0, time - last));
      last = time;
      if (now < 2.5) return void (driving = false);
      const left = heading > 0 ? 1 - along : along;
      // It pulls up gently at the end, and takes its time in Iowa.
      const pace = clamp(left * 14, 0.12, 1) * (along > ENTER - 0.02 && along < LEAVE + 0.02 ? 0.6 : 1);
      along = clamp(along + (heading * pace * dt) / DRIVE_MS);
      // A plane leaves as you get there, of course.
      if (heading > 0 && along > 0.93) takeOff = Math.min(1, takeOff + dt / 3200);
      if (heading < 0 && along < 0.6) takeOff = 0;
      redraw();
      if ((heading > 0 && along >= 1 && takeOff >= 1) || (heading < 0 && along <= 0)) driving = false;
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  again.addEventListener('click', () => drive(heading > 0 ? -1 : 1));

  /** The part of the world to show, never so far out that the river's data runs out at the bottom of the screen. */
  function fit(box: Box, v: View): Map {
    const make = (b: Box) => {
      const { at, metresPerPixel } = fitMap(b, v.focus);
      return { at, size: 111_195 / metresPerPixel };
    };
    const map = make(box);
    const lowest = D.south[D.south.length - 1][1] + 0.012;
    const short = (v.H + 70 - map.at([0, lowest])[1]) / (map.at([0, lowest])[1] - (v.focus.y + v.focus.h / 2));
    if (short <= 0) return map;
    const [x, y, k] = [(box.west + box.east) / 2, (box.north + box.south) / 2, 0.5 / (1 + short)];
    const [w, h] = [(box.east - box.west) * k, (box.north - box.south) * k];
    return make({ west: x - w, east: x + w, south: y - h, north: y + h });
  }

  return {
    place: { lon: -95.918, lat: 41.29 },
    scale: (t) => {
      const i = clamp(Math.floor(t), 0, 2);
      return 111_195 / lerp(maps[i].size, maps[i + 1].size, clamp(t - i));
    },
    frames() {
      const w = wide();
      const bent = Math.hypot(...bend.border) > 0.001 ? LINE.map((p, i) => tug(lines[1][i], p, bend.border, w)) : lines[1];
      return [lines[0], bent, lines[2], lines[3]].map((line) => ({ line }));
    },
    // Turned a quarter, so south to north becomes left to right.
    sign: () => LINE.filter((p) => p[1] > 41.243 && p[1] < 41.33).map(([lon, lat]) => [lat, lon * SQUASH]),

    layout(v: View) {
      view = v;
      const boxes: Box[] = v.wide
        ? [
            { west: -95.952, east: -95.866, south: 41.254, north: 41.322 },
            { west: -95.942, east: -95.894, south: 41.2655, north: 41.3065 },
            { west: -95.942, east: -95.894, south: 41.2655, north: 41.3065 },
            { west: -95.936, east: -95.886, south: 41.2645, north: 41.309 },
          ]
        : [
            { west: -95.944, east: -95.884, south: 41.263, north: 41.309 },
            { west: -95.934, east: -95.8885, south: 41.268, north: 41.305 },
            { west: -95.934, east: -95.8885, south: 41.268, north: 41.305 },
            { west: -95.931, east: -95.883, south: 41.2665, north: 41.3075 },
          ];
      maps = boxes.map((box) => fit(box, v));
      lines = maps.map((m) => LINE.map(m.at));
      for (const { node, all } of [bankMask, ghostMask, streamMask]) for (const n of [node, all]) set(n, { width: v.W + 200, height: v.H + 200 });
      for (const l of labels) {
        const p = v.wide ? l.wide : l.phone;
        l.node.style.display = p ? '' : 'none';
        if (p) {
          const [x, y] = maps[l.step].at(p);
          set(l.node, { x, y });
        }
      }
      const [x, y] = maps[0].at([-95.9172, 41.2838]);
      set(town, { transform: `translate(${x} ${y}) scale(${maps[0].size / 8600})` });
    },

    draw(t: number) {
      now = t;
      const i = clamp(Math.floor(t), 0, 2);
      const k = clamp(t - i);
      const [m, n] = [maps[i], maps[i + 1]];
      const at = (p: Pt): Pt => {
        const [a, b] = [m.at(p), n.at(p)];
        return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      };
      const w = lerp(m.size, n.size, k) * WIDE;
      // What people did to the river counts in its own step, and unwinds on the way to the next.
      const own = clamp(1 - Math.abs(t - 1));
      const tugged = (off: Pt) => (p: Pt) => tug(at(p), p, off, wide() * own);
      const all = presence(t, 4);

      // Scrolling on without playing lets the river jump by itself.
      const jumped = Math.max(flood, clamp((t - 1.12) / 0.6));
      const then = Math.min(fade(t, 0.3, 0.7), 1 - clamp((jumped - 0.8) / 0.2));
      const isToday = Math.max(1 - fade(t, 0.3, 0.7), clamp((jumped - 0.75) / 0.25));
      const pondNow = Math.max(1 - fade(t, 0.2, 0.6), clamp((jumped - 0.45) / 0.4));

      show(today, all * isToday);
      const riverPath = toPath(D.river.map(at), true);
      river(riverPath);
      set(riverBank, { d: riverPath });
      show(pond, all * pondNow);
      const lakePath = toPath(D.lake.map(tugged(bend.border)), true);
      lake(lakePath);
      set(lakeShore, { d: lakePath });

      show(before, all * then);
      const through = clamp(jumped / 0.4);
      const drain = clamp((jumped - 0.3) / 0.45);
      const off: Pt = [lerp(bend.river[0], bend.border[0], jumped), lerp(bend.river[1], bend.border[1], jumped)];
      const loop = OLD_BED.map(tugged(off));
      if (all * then) {
        const neck = D.neck.map(at);
        const long = lineLength(neck);
        const ds = [`${toPath(D.south.map(tugged(off)))}${toPath(D.north.map(tugged(off)))}`, toPath(loop), toPath(neck)];
        for (const { extra, paths } of brushes)
          paths.forEach((path, j) => {
            const size = j === 1 ? w * (1 - drain) : w;
            set(path, { d: ds[j], 'stroke-width': size ? size + extra : 0 });
            path.style.display = (j === 1 && drain === 1) || (j === 2 && through === 0) ? 'none' : '';
            if (j === 2) set(path, { 'stroke-dasharray': `${long} ${long * 3}`, 'stroke-dashoffset': long * (1 - through) });
          });
        // The streaks run downstream, on both sides of the border.
        const path = toPath([...D.north.map(tugged(off)), ...loop, ...D.south.map(tugged(off))]);
        set(stream, { d: path, 'stroke-width': w * 0.55, 'stroke-dashoffset': -flow, opacity: rush * (1 - drain) });
        set(streamCut, { d: path, 'stroke-width': w * 0.55 - 2.6 });
      }

      const bed = all * Math.min(clamp((jumped - 0.5) / 0.3), fade(t, 0.5, 0.9, 2.2, 2.6));
      show(ghost, bed);
      if (bed) {
        const d = toPath(OLD_BED.map(tugged(bend.border)));
        set(ghost, { d, 'stroke-width': w + 1.6 });
        set(ghostCut, { d, 'stroke-width': w - 1.6 });
        set(ghostWater, { d: riverPath + lakePath });
      }

      for (const l of labels) show(l.node, all * fade(t, l.step - 0.35, l.step - 0.03, l.step + 0.03, l.step + 0.35));
      show(town, all * fade(t, -0.3, -0.03, 0.05, 0.35));

      const canPull = fade(t, 0.65, 0.97, 1.05, 1.35) * (bend.broken ? 1 - clamp(flood * 6) : 1);
      show(grip.node, canPull);
      grip.place(tug(maps[1].at(HOLD), HOLD, bend.river, wide()));

      // The drive. The car sets off once for every visit.
      const out = fade(t, 2.45, 2.9, 3.1, 3.5);
      show(airport, out);
      show(plane, out * (1 - clamp((takeOff - 0.8) / 0.2)));
      show(car, out);
      if (t < 2.4 && arrived) {
        arrived = false;
        [along, takeOff, heading] = [0, 0, 1];
      }
      if (t > 2.85 && !arrived) {
        arrived = true;
        if (calm.matches) {
          along = (ENTER + LEAVE) / 2;
          redraw();
        } else drive(1);
      }
      if (out) {
        const runways = toPath(D.runways[0].map(at)) + toPath(D.runways[1].map(at)) + toPath(D.runways[2].map(at));
        for (const strip of strips) set(strip, { d: runways });
        const path = toPath(D.road.map(at));
        for (const layer of road) set(layer, { d: path });
        const s = view.wide ? 1.2 : 0.8;
        const [x, y] = at(DRIVE[Math.round(along * 599)]);
        set(car, { transform: `translate(${x} ${y}) scale(${s})` });
        set(carBody, { transform: `scale(${heading} 1)` });
        // The sign flips over at the state line.
        const flip = clamp(Math.min(Math.abs(along - ENTER), Math.abs(along - LEAVE)) / 0.016, 0.04);
        set(board, { transform: `scale(${flip} 1)` });
        boardText.textContent = along > ENTER && along < LEAVE ? 'Iowa' : 'Nebraska';

        const [head, tail] = [at(D.runways[1][0]), at(D.runways[1][1])];
        const go = takeOff ** 2 * 1.5;
        const angle = (Math.atan2(tail[1] - head[1], tail[0] - head[0]) * 180) / Math.PI + 90;
        const p: Pt = [lerp(head[0], tail[0], 0.12 + go), lerp(head[1], tail[1], 0.12 + go)];
        set(plane, { transform: `translate(${p}) rotate(${angle}) scale(${s * (1 + 0.7 * takeOff ** 2)})` });
      }
    },
  };
};

/** Pulls a point on screen along with the bend. The further from people's hands, the less it moves. */
function tug(to: Pt, p: Pt, off: Pt, width: number): Pt {
  const d = dist([p[0] * SQUASH, p[1]], [HOLD[0] * SQUASH, HOLD[1]]) / FELT;
  const k = width * Math.exp(-d * d);
  return [to[0] + off[0] * k, to[1] + off[1] * k];
}
