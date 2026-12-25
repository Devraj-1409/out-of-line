import './style.css';
import { clamp, dist, joinParts, lerp, ringArea, toPath, type Pt } from '../../geo.ts';
import { makeGrip } from '../../grip.ts';
import { byId, calm, el, fade, set, show, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { BIG, clockIn, LITTLE, stepOver, type Clock } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as { big: Pt[]; little: Pt[]; meridian: number; closest: [Pt, Pt] };
const MID = 65.77;
const SQUASH = Math.cos((MID * Math.PI) / 180);
const [SHORE_BIG, SHORE_LITTLE] = D.closest;
const BOX = { west: -169.1201, east: -168.8961, south: 65.7394, north: 65.82 };

/** Where the map sits: the screen position of the border at latitude MID, and pixels per degree of latitude. */
type Place = { x: number; y: number; k: number };
const project = ({ x, y, k }: Place, p: Pt): Pt => [x + (p[0] - D.meridian) * SQUASH * k, y - (p[1] - MID) * k];
const unproject = ({ x, y, k }: Place, p: Pt): Pt => [D.meridian + (p[0] - x) / (SQUASH * k), MID - (p[1] - y) / k];

/** The same dice every time, so the ice doesn't change when the window does. */
function dice(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Broken ice: every floe is the ground nearest to its own middle, minus half a crack. */
function breakIce(W: number, H: number, size: number, crack: number) {
  const roll = dice(1867);
  const [nx, ny] = [Math.ceil(W / size) + 3, Math.ceil(H / size) + 3];
  const seeds = Array.from({ length: nx * ny }, (_, i): Pt => [((i % nx) - 1 + roll() * 0.85) * size, (Math.floor(i / nx) - 1 + roll() * 0.85) * size]);
  return seeds.map((s, i) => {
    let ring: Pt[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [s[0] + x * size * 1.2, s[1] + y * size * 1.2]);
    const width = crack * (0.6 + roll() * 0.8);
    seeds.forEach((o, j) => {
      const d = dist(s, o);
      if (i === j || d > size * 3) return;
      const [ux, uy] = [(o[0] - s[0]) / d, (o[1] - s[1]) / d];
      const over = (p: Pt) => (p[0] - s[0]) * ux + (p[1] - s[1]) * uy - (d - width) / 2;
      ring = ring.flatMap((p, k) => {
        const q = ring[(k + 1) % ring.length];
        const [a, b] = [over(p), over(q)];
        const cut: Pt[] = a > 0 !== b > 0 ? [[lerp(p[0], q[0], a / (a - b)), lerp(p[1], q[1], a / (a - b))]] : [];
        return a <= 0 ? [p, ...cut] : cut;
      });
    });
    return { at: s, ring, when: roll() };
  });
}

export const create: CreateStory = ({ under, over, defs, redraw }) => {
  let view: View;
  let places: Place[] = [];
  const last = { t: -1 };

  const scene = el('g', {}, under);
  const seaLayer = el('g', {}, scene);
  const sea = water(seaLayer, 'shallows');
  const waves = seaLayer.lastElementChild!;
  const iceClip = el('path', { 'clip-rule': 'evenodd' }, el('clipPath', { id: 'diomede-ice' }, defs));
  const ice = el('g', { 'clip-path': 'url(#diomede-ice)' }, scene);
  const iceMap = el('g', {}, ice);
  let floes: { node: SVGPathElement; at: Pt; when: number; area: number }[] = [];
  const coast = el('path', { class: 'coast' }, scene);
  const loose = el('g', {}, scene);
  let strays: { node: SVGGElement; x: number; y: number }[] = [];

  const text = (parent: Element, cls: string, words: string) => el('text', { class: cls }, parent, words);
  const countries = el('g', {}, over);
  const russia = text(countries, 'country', 'Russia');
  const states = text(countries, 'country', 'United States');
  const islandNames = el('g', {}, over);
  const bigName = text(islandNames, 'place', 'Big Diomede');
  const littleName = text(islandNames, 'place', 'Little Diomede');

  // The treaty's own words, climbing the line.
  const north = el('g', {}, over);
  const words = text(north, 'diomede-words', '');
  const compass = el('g', {}, north);
  el('circle', { r: 27, class: 'hole' }, compass);
  const needle = el('g', {}, compass);
  el('path', { d: 'M0-21L7 0H-7Z', class: 'diomede-ink', style: 'stroke-width:2' }, needle);
  el('path', { d: 'M0 21L7 0H-7Z', class: 'diomede-paper', style: 'stroke-width:2' }, needle);
  text(compass, 'place', 'N').setAttribute('y', '-36');

  const swim = el('path', { class: 'old-line' }, over);

  // The walk.
  const walk = el('g', { class: 'diomede-walk' }, over);
  const hint = el('g', {}, walk);
  const [hintLine, hintTip] = [el('path', { class: 'old-line' }, hint), el('path', { class: 'measure' }, hint)];
  const trail = el('g', {}, walk);
  const walker = makeWalker(walk);
  const [result, go] = [byId('diomede-result'), byId('diomede-go')];
  /** Everything about the walk is measured on the screen as it is in step 2. */
  let at: Pt = [0, 0];
  let target: Pt = [0, 0];
  let route: Pt | null = null;
  let onBig = false;
  let moved = false;
  let strode = 0;
  let foot = 1;
  let prints: { p: Pt; turn: number; node: SVGElement }[] = [];
  let running = false;
  let before = 0;
  let minute = 0;

  const grip = makeGrip(walk, 'The walker. Use the arrow keys to walk over the ice.', (to) => {
    route = null;
    head(to);
  });
  set(grip.node.firstElementChild!, { r: 40 });
  walk.append(walker.node);

  function head(to: Pt) {
    const f = view.focus;
    const tall = walker.size() * 142;
    target = [clamp(to[0], f.x + 24, f.x + f.w - 24), clamp(to[1], 16 + tall, view.wide ? view.H - 80 : f.y + f.h)];
    grip.place(target);
    moved = true;
    show(hint, 0);
    if (calm.matches) {
      at = target;
      sides(at[0] < places[1].x);
      walker.pose(at, 0);
    } else run();
  }

  const clock = () => clockIn(onBig ? BIG : LITTLE, Date.now());
  function sides(big: boolean) {
    if (big === onBig) return;
    onBig = big;
    walker.flip(clock(), big);
    result.textContent = stepOver(Date.now(), big);
    go.textContent = big ? 'Walk back' : 'Walk across';
  }
  function keepTime() {
    clearTimeout(minute);
    if (Math.abs(last.t - 1) > 0.6 || over.style.display === 'none') return;
    walker.tell(clock());
    minute = window.setTimeout(keepTime, 60_050 - (Date.now() % 60_000));
  }

  function print(p: Pt, turn: number) {
    const node = prints.length > 260 ? prints.shift()!.node : el('g', {}, trail);
    if (!node.firstChild) el('ellipse', { class: 'diomede-print', rx: 4.2, ry: 2.1 }, node);
    set(node, { transform: `translate(${p})rotate(${turn})scale(${walker.size()})` });
    prints.push({ p: unproject(places[1], p), turn, node });
  }

  function run() {
    if (running) return;
    running = true;
    before = performance.now();
    requestAnimationFrame(frame);
  }
  function frame(now: number) {
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    if (route) {
      const left = dist(target, route);
      const by = Math.min(1, (dt * (view.wide ? 210 : 110)) / (left || 1));
      target = [lerp(target[0], route[0], by), lerp(target[1], route[1], by)];
      grip.place(target);
      if (left < 1) route = null;
    }
    const pull = 1 - Math.exp(-dt * 13);
    const to: Pt = [lerp(at[0], target[0], pull), lerp(at[1], target[1], pull)];
    const went = dist(at, to);
    if (went > 0.05) {
      const turn = Math.atan2(to[1] - at[1], to[0] - at[0]);
      strode += went;
      const stride = 13 * walker.size();
      // A quick drag covers several strides in one frame.
      for (let k = Math.floor(strode / stride); k > 0; k--) {
        const s = clamp(1 - (strode - stride) / went);
        foot = -foot;
        const side = foot * 3.6 * walker.size();
        print([lerp(at[0], to[0], s) - Math.sin(turn) * side, lerp(at[1], to[1], s) + Math.cos(turn) * side], (turn * 180) / Math.PI);
        strode -= stride;
      }
    }
    const speed = dt ? (to[0] - at[0]) / dt : 0;
    at = to;
    sides(at[0] < places[1].x);
    const lively = walker.move(at, went, speed, dt);
    const away = over.style.display === 'none' || Math.abs(last.t - 1) > 0.6;
    running = !away && (lively || route !== null || dist(at, target) > 0.3);
    if (running) requestAnimationFrame(frame);
    else {
      at = target;
      walker.pose(at, 0);
    }
  }

  go.addEventListener('click', () => {
    const inland = (shore: Pt, by: number): Pt => [shore[0] + by * 0.0022, shore[1] - by * 0.0005];
    const to = project(places[1], onBig ? inland(SHORE_LITTLE, 1) : inland(SHORE_BIG, -1));
    if (calm.matches) return head(to);
    moved = true;
    show(hint, 0);
    route = to;
    run();
  });

  // Step 3 never stands still: the sea keeps sliding by as the line heads north.
  let sailing = false;
  let sailed = 0;
  function sail(then: number) {
    requestAnimationFrame((now) => {
      sailing = over.style.display !== 'none' && Math.abs(last.t - 2) < 0.4;
      if (!sailing) return;
      sailed += Math.min(50, now - then) / 1000;
      drift();
      sail(now);
    });
  }
  function drift() {
    const round = view.H + 260;
    for (const f of strays) set(f.node, { transform: `translate(${f.x.toFixed(1)} ${(((f.y + sailed * 26) % round) - 130).toFixed(1)})` });
    set(waves, { transform: `translate(0 ${(sailed * 26) % 16})` });
    set(needle, { transform: `rotate(${calm.matches ? 0 : Math.sin(sailed * 1.7) * 5 + Math.sin(sailed * 2.9) * 3})` });
  }

  const placeAt = (t: number): Place => {
    const c = clamp(t, 0, 3);
    const i = Math.min(2, Math.floor(c));
    const [a, b, s] = [places[i], places[i + 1], c - i];
    return { x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s), k: Math.exp(lerp(Math.log(a.k), Math.log(b.k), s)) };
  };

  return {
    place: { lat: 65.77, lon: D.meridian },
    scale: (t) => 111_195 / placeAt(t).k,
    frames: () => places.map(({ x }) => ({ line: joinParts([[[x, view.H + 90], [x, -90]]], [1]) })),
    // Turned a quarter: the line runs north from left to right, with each island on a short stalk.
    sign: () => {
      const flat = (p: Pt): Pt => [p[1], (p[0] - D.meridian) * SQUASH];
      const loop = (ring: Pt[], near: number): Pt[] => {
        const r = ring.map(flat);
        const s = r.reduce((best, p, i) => (Math.abs(p[1]) < Math.abs(r[best][1]) ? i : best), near);
        return [[r[s][0], 0], ...r.slice(s), ...r.slice(1, s + 1), [r[s][0], 0]];
      };
      return [[65.722, 0], ...loop(D.little, 0), ...loop(D.big, 0), [65.838, 0]];
    },

    layout(v: View) {
      const [held, goal] = places.length ? [unproject(places[1], at), unproject(places[1], target)] : [null, null];
      view = v;
      const f = v.focus;
      const k = Math.min(f.w / ((BOX.east - BOX.west) * SQUASH), f.h / (BOX.north - BOX.south)) * (v.wide ? 0.94 : 0.9);
      const middle = (BOX.west + BOX.east) / 2;
      const both: Place = {
        x: f.x + f.w / 2 + (D.meridian - middle) * SQUASH * k,
        y: f.y + f.h / 2 + ((BOX.south + BOX.north) / 2 - MID) * k,
        k,
      };
      const near = Math.min((f.w * 0.56) / ((SHORE_LITTLE[0] - SHORE_BIG[0]) * SQUASH), (f.h * 0.56) / (SHORE_BIG[1] - SHORE_LITTLE[1]));
      const strait: Place = { x: f.x + f.w * 0.5, y: f.y + f.h * (v.wide ? 0.62 : 0.66), k: near };
      const empty: Place = { x: f.x + f.w * (v.wide ? 0.5 : 0.5), y: v.H + 60 + (BOX.north - MID) * k * 0.9, k: k * 0.9 };
      places = [both, strait, empty, both];

      walker.resize(v.wide ? clamp((v.H / 900) * 1.45, 1, 1.45) : 0.9);
      const start = project(strait, [SHORE_LITTLE[0] + 0.0022, SHORE_LITTLE[1] - 0.0005]);
      at = held && moved ? project(strait, held) : start;
      target = goal && moved ? project(strait, goal) : start;
      grip.place(target);
      set(grip.node.firstElementChild!, { r: 40 * walker.size(), cy: -30 * walker.size() });
      walker.pose(at, 0);
      for (const p of prints) set(p.node, { transform: `translate(${project(strait, p.p)})rotate(${p.turn})scale(${walker.size()})` });
      const [from, to] = [project(strait, SHORE_LITTLE), project(strait, SHORE_BIG)];
      const angle = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
      const tip = (turn: number): Pt => [to[0] + 13 * Math.cos(((angle + turn) * Math.PI) / 180), to[1] + 13 * Math.sin(((angle + turn) * Math.PI) / 180)];
      set(hintLine, { d: toPath([from, to]) });
      set(hintTip, { d: toPath([tip(150), to, tip(-150)]) });

      iceMap.replaceChildren();
      floes = breakIce(v.W, v.H, v.wide ? 104 : 58, v.wide ? 9 : 6).map(({ at: mid, ring, when }) => ({
        node: el('path', { class: 'diomede-floe', d: toPath(ring.map((p): Pt => [p[0] - mid[0], p[1] - mid[1]]), true) }, iceMap),
        at: mid,
        when,
        // Only whole floes count, not the ones cut short at the edge.
        area: mid[0] > 0 && mid[1] > 0 && mid[0] < v.W && mid[1] < v.H ? ringArea(ring) : 0,
      }));

      // Loose ice for the way north, and somebody asleep on it.
      loose.replaceChildren();
      const ride = v.wide ? 1 : 0.62;
      const spots: Pt[] = v.wide
        ? [[-0.3, 0.2], [-0.13, 0.62], [-0.44, 0.86], [0.27, 0.72], [0.4, 0.12], [-0.6, 0.45], [0.37, 0.94], [-0.68, 0.05]]
        : [[-0.3, 0.42], [-0.17, 0.13], [0.33, 0.45], [0.2, 0.7], [-0.36, 0.72], [-0.2, 0.93], [0.4, 0.95]];
      const byArea = [...floes].sort((a, b) => b.area - a.area);
      strays = spots.map(([x, y], i) => {
        const node = el('g', {}, loose);
        el('path', { class: 'diomede-floe', d: byArea[i ? 4 + i * 3 : 0].node.getAttribute('d')! }, node);
        if (i === 0) drawSeal(node, ride);
        return { node, x: empty.x + x * (v.wide ? f.w : v.W), y: y * v.H + 130 };
      });
      drift();

      const label = (node: Element, p: Pt) => set(node, { x: p[0], y: p[1] });
      label(bigName, project(both, [-169.062, 65.783]));
      // The name goes on the island if it fits, and otherwise next to it.
      const spot = project(both, v.wide ? (k > 7600 ? [-168.9235, 65.754] : [-168.912, 65.7718]) : [-168.921, 65.7325]);
      label(littleName, spot);
      const top = f.y + (v.wide ? 8 : 14);
      label(russia, [v.wide ? -90 : -60, top]);
      label(states, [v.wide ? 120 : 68, top]);
      set(words, { x: 0, y: 0, transform: `translate(${empty.x + (v.wide ? 34 : 26)} ${v.wide ? v.H * 0.54 : f.y + f.h * 0.53})rotate(-90)` });
      words.textContent = v.wide && v.H > 760 ? '“due north, without limitation, into the same Frozen ocean”' : '“due north, without limitation”';
      set(compass, { transform: `translate(${empty.x + (v.wide ? 190 : 110)} ${v.wide ? v.H * 0.3 : f.y + 110})scale(${v.wide ? 1.25 : 0.9})` });
      redraw();
    },

    draw(t: number) {
      last.t = t;
      const place = placeAt(t);
      const rings = [D.big, D.little].map((r) => toPath(r.map((p) => project(place, p)), true)).join('');
      const all = `M-90-90H${view.W + 90}V${view.H + 90}H-90Z${rings}`;
      sea(all);
      set(iceClip, { d: all });
      set(coast, { d: rings });
      show(scene, presence(t, 4));

      const frozen = fade(t, 0.3, 0.95, 1.05, 1.6);
      ice.style.display = frozen ? '' : 'none';
      show(seaLayer, 1 - 0.45 * frozen);
      const zoom = place.k / places[1].k;
      const pinned = `translate(${place.x - places[1].x * zoom} ${place.y - places[1].y * zoom})scale(${zoom})`;
      set(iceMap, { transform: pinned });
      if (frozen)
        for (const f of floes) {
          const size = clamp((frozen - f.when * 0.6) / 0.4);
          set(f.node, { transform: `translate(${f.at})scale(${0.4 + 0.6 * size})`, opacity: size });
        }
      set(walk, { transform: pinned });
      show(walk, fade(t, 0.75, 0.97, 1.03, 1.25));
      if (Math.abs(t - 1) < 0.5) keepTime();

      set(countries, { transform: `translate(${place.x})` });
      show(loose, fade(t, 1.55, 1.95, 2.05, 2.45));
      // On a short phone the treaty's words need all the room there is.
      const tight = !view.wide && view.focus.h < 310;
      show(countries, Math.max(fade(t, -0.3, 0, 0.1, 0.35), tight ? fade(t, 2.7, 3, 3.05, 3.4) : fade(t, 1.7, 2, 3.05, 3.4)));
      show(islandNames, Math.max(fade(t, -0.3, 0, 0.1, 0.35), fade(t, 2.75, 3, 3.05, 3.4)));
      show(north, fade(t, 1.65, 1.97, 2.03, 2.35));
      show(swim, fade(t, 2.6, 2.7, 3.05, 3.4));
      const swam = clamp((t - 2.6) / 0.4);
      const [from, to] = [project(place, SHORE_LITTLE), project(place, SHORE_BIG)];
      set(swim, { d: toPath([from, [lerp(from[0], to[0], swam), lerp(from[1], to[1], swam)]]) });
      if (Math.abs(t - 2) < 0.4 && !sailing && !calm.matches) {
        sailing = true;
        sail(performance.now());
      }
    },
  };
};

/** A seal having a rest. */
function drawSeal(parent: Element, size: number) {
  const g = el('g', { class: 'diomede-walker', transform: `scale(${size})translate(0 8)` }, parent);
  el('path', { class: 'diomede-ink', d: 'M-30 1C-22-11-2-17 12-16C15-25 29-26 32-17C34-12 28-10 26-8C22 1 8 4-6 4C-16 4-24 4-30 1L-40-6L-39 1L-43 6Z' }, g);
  el('path', { class: 'diomede-trim', d: 'M22.5-18q2 1.8 4 0M8-3l7 6' }, g);
}

/** Someone in a parka, carrying today on a stick. */
function makeWalker(parent: Element) {
  const node = el('g', { class: 'diomede-walker' }, parent);
  const body = el('g', {}, node);
  const back = el('path', { class: 'diomede-limb' }, body);
  const front = el('path', { class: 'diomede-limb' }, body);
  const arm = el('path', { class: 'diomede-limb' }, body);
  const torso = el('g', {}, body);
  const sign = el('g', {}, torso);
  el('path', { class: 'diomede-limb', d: 'M0 4V-44', style: 'stroke-width:3' }, sign);
  // The calendar: today's leaf, and one that turns over it.
  const pad = el('g', { transform: 'translate(0 -122)' }, sign);
  const leaf = () => {
    const g = el('g', {}, pad);
    el('rect', { class: 'diomede-paper', x: -41, y: 0, width: 82, height: 80, rx: 5 }, g);
    el('path', { class: 'diomede-ink', d: 'M-41 22V5q0-5 5-5H36q5 0 5 5V22Z', style: 'stroke-width:2.5' }, g);
    const [weekday, day, time] = [
      el('text', { class: 'diomede-weekday', y: 15.5 }, g),
      el('text', { class: 'diomede-day', y: 54 }, g),
      el('text', { class: 'diomede-time', y: 72 }, g),
    ];
    return { g, tell: (c: Clock) => [weekday, day, time].forEach((n, i) => (n.textContent = [c.weekday, String(c.day), c.time][i])) };
  };
  const [below, above] = [leaf(), leaf()];
  el('path', { class: 'diomede-paper', d: 'M-20-5V5M20-5V5', style: 'stroke-width:3' }, pad);

  // A parka with a fur trim, and a hood with a ruff.
  el('path', { class: 'diomede-ink', d: 'M-8-45C-13-36-15-26-15.5-16H15.5C15-26 13-36 8-45Z' }, torso);
  el('path', { class: 'diomede-trim', d: 'M-14-21.5l3.5 2.4 3.5-2.4 3.5 2.4 3.5-2.4 3.5 2.4 3.5-2.4 3.5 2.4 3.5-2.4' }, torso);
  el('path', { class: 'diomede-ink', d: 'M-12-52a12 12 0 0 1 24 0q0 11-9 12h-7q-8-2-8-12Z' }, torso);
  const ruff = Array.from({ length: 11 }, (_, i) => (i / 11) * Math.PI * 2).map((a): Pt => [3.5 + Math.cos(a) * 8, -52 + Math.sin(a) * 9]);
  el('path', { class: 'diomede-paper', style: 'stroke-width:2', d: `M${ruff[10]}${ruff.map((p) => `A2.9 2.9 0 0 1 ${p}`).join('')}Z` }, torso);
  el('path', { class: 'diomede-limb', style: 'stroke-width:2.4', d: 'M2.4-53.5v1.6M7.6-53.5v1.6' }, torso);
  el('path', { class: 'diomede-limb', style: 'stroke-width:1.6', d: 'M3-48q2 1.8 4 0' }, torso);
  el('path', { class: 'diomede-limb', d: 'M5-37Q11-28 18-32', style: 'stroke-width:7' }, torso);
  el('path', { class: 'diomede-trim', d: 'M13.2-34.5l1 5' }, torso);
  torso.insertBefore(sign, torso.firstChild);

  let size = 1;
  let facing = -1;
  let turned = -1;
  let phase = 0;
  let pace = 0;
  let sway = 0;
  let swing = 0;
  let hop = 0;
  /** Counts down from 1 while a leaf turns. */
  let turning = 0;
  let forward = true;
  let now: Clock | null = null;

  function draw(at: Pt) {
    const up = Math.sin(Math.PI * hop) * 20;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const bob = Math.abs(c) * 2.2 * pace;
    set(node, { transform: `translate(${at[0].toFixed(1)} ${(at[1] - up).toFixed(1)})scale(${size})` });
    set(body, { transform: `scale(${turned.toFixed(3)} 1)` });
    const leg = (swinging: number, lift: number, hip: number) => {
      const x = hip + swinging * 9 * pace;
      const y = -2.5 - Math.max(0, lift) * 6 * pace - (hop ? up * 0.12 : 0);
      return `M${hip}-17L${x.toFixed(1)} ${y.toFixed(1)}h4`;
    };
    set(back, { d: leg(-s, -c, -5) });
    set(front, { d: leg(s, c, 5) });
    set(arm, { d: `M-7-${38 + bob}Q-14-${30 + bob} ${(-14 + s * 9 * pace).toFixed(1)}-${(24 + bob + (hop ? up : 0)).toFixed(1)}` });
    set(torso, { transform: `translate(0 ${-bob.toFixed(1)})rotate(${(pace * 4).toFixed(1)} 0 -18)` });
    // Writing never runs backwards, whichever way the walker faces.
    set(sign, { transform: `translate(18 -32)rotate(${(sway * turned - pace * 4).toFixed(2)})scale(0.85)` });
    set(pad, { transform: `translate(0 -122)scale(${turned < 0 ? -1 : 1} 1)` });
    // The old leaf lifts away on the way to tomorrow. On the way back it falls into place again.
    const open = forward ? 1 - turning : turning;
    set(above.g, { transform: `scale(1 ${Math.max(0.001, 1 - open).toFixed(3)})`, visibility: turning > 0 ? 'visible' : 'hidden' });
  }

  return {
    node,
    size: () => size,
    resize: (to: number) => (size = to),
    /** Standing still. */
    pose(at: Pt, speed: number) {
      [pace, sway, swing, hop, turning, turned] = [speed, 0, 0, 0, 0, facing];
      if (now) below.tell(now);
      draw(at);
    },
    /** One moment of walking. Returns whether anything is still moving. */
    move(at: Pt, went: number, speed: number, dt: number) {
      if (Math.abs(speed) > 12) facing = speed < 0 ? -1 : 1;
      turned += (facing - turned) * Math.min(1, dt * 14);
      // Legs keep up with the ground, but not faster than a person could.
      phase += Math.min(went / (9 * size), dt * 26);
      pace += ((went / (dt || 1) > 14 ? 1 : 0) - pace) * Math.min(1, dt * 12);
      swing += (-clamp(speed / 28, -20, 20) - sway) * 70 * dt - swing * 6.5 * dt;
      sway += swing * dt;
      hop = Math.max(0, hop - dt / 0.45);
      const wasTurning = turning > 0;
      turning = Math.max(0, turning - dt / 0.5);
      if (wasTurning && !turning && now) below.tell(now);
      draw(at);
      return pace > 0.02 || Math.abs(sway) > 0.15 || Math.abs(swing) > 0.5 || hop > 0 || turning > 0 || Math.abs(turned - facing) > 0.02;
    },
    /** Over the line: a hop, and the calendar turns. */
    flip(to: Clock, ahead: boolean) {
      const old = now ?? to;
      now = to;
      forward = ahead;
      [turning, hop] = [1, 1];
      below.tell(ahead ? to : old);
      above.tell(ahead ? old : to);
    },
    tell(c: Clock) {
      now = c;
      if (!turning) below.tell(c);
    },
  };
}
