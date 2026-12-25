import './style.css';
import { clamp, dist, joinParts, lerp, mix, nearestOnRing, resample, smooth, toPath, type Pt } from '../../geo.ts';
import { makeGrip } from '../../grip.ts';
import { byId, calm, el, fade, set, show, tween, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { buildVoyage, REACH, toKm } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as { border: Pt[]; coast: Pt[]; river: Pt[]; water: Pt[][]; islands: Pt[][] };
const STEPS = 4;
/** The border in three parts: along the northern parallel, the 10 km line, and back along the southern parallel. */
const NORTH = D.border.slice(0, 8);
const UPRIVER = D.border.slice(7, 190);
const SOUTH = D.border.slice(189);
/** Shares of the line: in from the sea, the three parts of the border, out to sea. */
const SHARES = [4, 12, 68, 12, 4];
const SOLID: [number, number] = [48, 1152];

/** A map projection: pixels per km, and where the middle of the story's map (0, 0 km) lands on screen. */
type Camera = { k: number; x: number; y: number };
const blend = (a: Camera, b: Camera, t: number): Camera => ({ k: lerp(a.k, b.k, t), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

export const create: CreateStory = ({ under, over, redraw }) => {
  const voyage = buildVoyage(D.river);
  const [border, coast, islands] = [D.border.map(toKm), D.coast.map(toKm), D.islands.map((r) => r.map(toKm))];
  const river = D.water.map((r) => r.map(toKm));
  const [north, upriver, south] = [NORTH, UPRIVER, SOUTH].map((l) => l.map(toKm));

  const scene = el('g', {}, under);
  const sea = water(scene, 'sea');
  const stream = water(scene, 'shallows');
  const shore = el('path', { class: 'coast' }, scene);
  const banks = el('path', { class: 'coast' }, scene);
  const text = (words: string, cls: string, parent: Element) => el('text', { class: cls }, parent, words);

  const names = el('g', {}, over);
  const pointer = el('path', { class: 'measure' }, names);
  const gambia = text('The Gambia', 'country', names);
  const senegalNorth = text('Senegal', 'country', names);
  const senegalSouth = text('Senegal', 'country', names);
  const atlantic = text('Atlantic', 'water', names);

  // The gunboat, seen from the side, with its middle on the river.
  const sail = el('g', {}, over);
  const ring = el('path', { class: 'gambia-ring' }, sail);
  const guns = el('g', {}, over);
  const boatLayer = el('g', {}, over);
  const grip = makeGrip(boatLayer, 'The gunboat. Use the left and right arrow keys to sail it.', (to) => {
    const c = cameraNow;
    setGoal(voyage.nearest([(to[0] - c.x) / c.k, -(to[1] - c.y) / c.k], goal));
  });
  grip.node.classList.add('gambia-boat');
  const hull = el('g', {}, grip.node);
  for (const [cx, cy, r] of [[-13, -39, 3.5], [-20, -46, 5], [-30, -51, 6.5]]) el('circle', { class: 'gambia-body', cx, cy, r }, hull);
  el('path', { class: 'gambia-stroke', d: 'M12-14V-36M12-35L22-31L12-27' }, hull);
  el('path', { class: 'gambia-solid', d: 'M-10-14V-32H-2V-14Z' }, hull);
  el('path', { class: 'gambia-body', d: 'M-20-3V-14H15V-3Z' }, hull);
  for (const x of [-13, -4, 5]) el('circle', { r: 1.6, cx: x, cy: -8.5, class: 'gambia-solid' }, hull);
  el('path', { class: 'gambia-stroke', d: 'M22-5L31-11', style: 'stroke-width: 5' }, hull);
  el('path', { class: 'gambia-solid', d: 'M-31-3H34L27 9H-25Z' }, hull);

  let view: View;
  let whole: Camera = { k: 1, x: 0, y: 0 };
  let bridgeView = whole;
  let cannonView = whole;
  let cameraNow = whole;
  let shipSize = 1;
  /** The line at the steps where nothing moves it. */
  let still: Pt[][] = [];
  /** Turns a map place (km) into a place on screen. */
  const put = (c: Camera, [x, y]: Pt): Pt => [c.x + x * c.k, c.y - y * c.k];
  const path = (c: Camera, l: Pt[], close = false) => toPath(l.map((p) => put(c, p)), close);
  const frameBox = (west: number, east: number, lat: number, width = view.focus.w): Camera => {
    const f = view.focus;
    const [a, b] = [toKm([west, lat]), toKm([east, lat])];
    const k = width / (b[0] - a[0]);
    return { k, x: f.x + f.w / 2 - ((a[0] + b[0]) / 2) * k, y: f.y + f.h / 2 + a[1] * k };
  };

  // The voyage. The boat sails towards `goal` and sweeps out the country as it goes.
  let goal = 0;
  let sailed = 0;
  let sailing = false;
  /** 0 while the ring draws the border, 1 once the real one has snapped in. */
  let real = 0;
  let arrived = false;
  let swept: Pt[] = [];
  const slider = byId<HTMLInputElement>('gambia-sail');
  const say = (id: string, words: string) => (byId(id).textContent = words);

  const sweep = () => (swept = voyage.roundTheEast(voyage.swept(sailed), upriver[0], upriver[upriver.length - 1]));
  sweep();
  function setGoal(s: number) {
    goal = clamp(s, 0, voyage.length);
    if (goal > voyage.length * 0.985) goal = voyage.length;
    slider.value = String((goal / voyage.length) * 100);
    if (!sailing) {
      sailing = true;
      requestAnimationFrame(step);
    }
  }
  function step() {
    const left = goal - sailed;
    // At most 7 km a frame, so a click at the far end of the slider is still a voyage.
    sailed = calm.matches || Math.abs(left) < 0.4 ? goal : sailed + clamp(left * 0.2, -7, 7);
    sweep();
    const there = sailed >= voyage.length;
    if (there !== arrived) {
      arrived = there;
      say('gambia-sail-result', there ? "That's the border. No map required." : '');
      byId('gambia-after').hidden = !there;
      const mine = there;
      tween(real, there ? 1 : 0, there ? 900 : 250, (v) => {
        if (arrived !== mine) return;
        real = v;
        redraw();
      });
    }
    redraw();
    sailing = sailed !== goal;
    if (sailing) requestAnimationFrame(step);
  }
  slider.addEventListener('input', () => setGoal((Number(slider.value) / 100) * voyage.length));
  // The river winds about, so on the keyboard left and right mean downstream and upstream.
  boatLayer.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    setGoal(goal + by * (e.shiftKey ? 30 : 10));
  }, true);

  /** The camera follows the boat, evenly, however much the river winds. On arrival it pulls back. */
  const pace = Array.from({ length: 61 }, (_, i) => {
    const around = Array.from({ length: 21 }, (_, j) => voyage.at((i / 60) * voyage.length + (j - 10) * 4)[0]);
    return around.reduce((a, b) => a + b) / around.length;
  });
  function sailCamera(): Camera {
    const all = frameBox(-15.62, -13.66, 13.52);
    const close = view.wide ? 1.3 : 1.75;
    const [k, span] = [all.k * close, view.focus.w / all.k];
    const at = clamp(sailed / voyage.length) * 60;
    const i = Math.min(59, Math.floor(at));
    const u = clamp((lerp(pace[i], pace[i + 1], at - i) - pace[0]) / (pace[60] - pace[0]));
    const west = toKm([-15.62, 13.52])[0];
    const middle = west + lerp(span / close / 2, span - span / close / 2, u);
    const near = { k, x: view.focus.x + view.focus.w / 2 - middle * k, y: view.focus.y + view.focus.h / 2 + toKm([0, 13.52])[1] * k };
    return blend(near, all, real);
  }

  // The cannon. Both balls fly 10 km and land on the line, which twangs.
  const POST = voyage.nearest(toKm([-14.4231, 13.3791]), voyage.length / 2);
  const post = voyage.at(POST);
  const half = border.findIndex((p) => p[0] === Math.max(...border.map((q) => q[0])));
  const targets = [border.slice(0, half), border.slice(half)].map((l) => nearestOnRing(post, l));
  const shots = targets.map(() => ({
    reach: el('path', { class: 'measure' }, guns),
    label: text('10 km', 'small', guns),
    trail: el('path', { class: 'gambia-ring' }, guns),
    ball: el('circle', { class: 'gambia-solid' }, guns),
    puff: Array.from({ length: 5 }, () => el('circle', { class: 'gambia-body' }, guns)),
  }));
  let flight = 0;
  let firing = false;
  let fired = 0;
  const hits = [
    'Right on the line, both of them. It makes a good story.',
    'Right on the line again.',
    'The agreement still only mentions a distance.',
  ];
  byId('gambia-fire').addEventListener('click', () => {
    if (firing) return;
    say('gambia-fire-result', '');
    const done = () => say('gambia-fire-result', hits[Math.min(fired++, hits.length - 1)]);
    if (calm.matches) {
      flight = 1;
      done();
      return redraw();
    }
    firing = true;
    let told = false;
    const start = performance.now();
    const tick = (now: number) => {
      // The balls land at 1; the puffs and the twang are over at 2.
      flight = clamp((now - start) / 950, 0, 2);
      if (flight >= 1 && !told) {
        told = true;
        done();
      }
      firing = flight < 2;
      redraw();
      if (firing) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  /** The line near a hit swings like a plucked string. */
  function twang(line: Pt[]): Pt[] {
    if (flight <= 1 || flight >= 2 || calm.matches) return line;
    const from = put(cannonView, post);
    const swing = 13 * (2 - flight) ** 2 * Math.sin((flight - 1) * 26);
    const ends = targets.map((p) => put(cannonView, p));
    return line.map((p) => {
      const d = Math.min(...ends.map((q) => dist(p, q)));
      if (d > 220) return p;
      const push = (swing * Math.exp(-((d / 75) ** 2))) / (dist(p, from) || 1);
      return [p[0] + (p[0] - from[0]) * push, p[1] + (p[1] - from[1]) * push];
    });
  }

  // The bridge, and the way round. Both roads are only sketched.
  const roads = el('g', {}, over);
  const longWay = el('path', { class: 'old-line' }, roads);
  const shortWay = el('path', { class: 'gambia-road' }, roads);
  const bridgeBed = el('path', { class: 'gambia-body' }, roads);
  const bridgePointer = el('path', { class: 'measure' }, roads);
  const bridgeText = text('the bridge', 'place', roads);
  const roundText = text('about 400 km', 'small', roads);
  const senegalUp = text('Senegal', 'country', roads);
  const senegalDown = text('Senegal', 'country', roads);
  const lorries = [0, 1].map(() => {
    const g = el('g', {}, roads);
    el('path', { class: 'gambia-body', d: 'M-15-6V-23H5V-6Z' }, g);
    el('path', { class: 'gambia-solid', d: 'M5-6V-17H11L15-11V-6Z' }, g);
    for (const cx of [-9, 9]) el('circle', { class: 'gambia-body', r: 3.6, cx, cy: -4 }, g);
    return g;
  });
  const BRIDGE = toKm([-15.58, 13.49]);
  const detour = (() => {
    const loop = voyage.swept(voyage.length, 24, 2);
    const rough = resample(voyage.roundTheEast(loop, [BRIDGE[0] - 1, BRIDGE[1] + 23], [BRIDGE[0] + 1, BRIDGE[1] - 26]), 300);
    // Roads don't copy every bend of the border.
    return rough.map((_, i): Pt => {
      const n = Math.min(16, i, 299 - i);
      const near = rough.slice(i - n, i + n + 1);
      return [near.reduce((a, p) => a + p[0], 0) / near.length, near.reduce((a, p) => a + p[1], 0) / near.length];
    });
  })();
  const direct = resample([detour[0], [BRIDGE[0] - 0.6, BRIDGE[1] + 8], BRIDGE, [BRIDGE[0] + 0.6, BRIDGE[1] - 8], detour[detour.length - 1]], 60);
  const length = (l: Pt[]) => l.reduce((s, p, i) => (i ? s + dist(l[i - 1], p) : 0), 0);
  const [longKm, shortKm] = [length(detour), length(direct)];
  let race = 0;
  let racing = 0;
  byId('gambia-race').addEventListener('click', () => {
    const run = ++racing;
    say('gambia-race-result', '');
    const start = performance.now();
    let told = 0;
    const tick = (now: number) => {
      if (run !== racing) return;
      race = calm.matches ? 1 : clamp((now - start) / 6500);
      const words = race >= 1 ? 'And there is the other one.' : race * longKm >= shortKm ? 'One is across already.' : '';
      const stage = race >= 1 ? 2 : words ? 1 : 0;
      if (stage !== told) {
        told = stage;
        say('gambia-race-result', words);
      }
      redraw();
      if (race < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  function cameraAt(t: number): Camera {
    const stops = [whole, sailCamera(), cannonView, bridgeView];
    const i = clamp(Math.floor(t), 0, STEPS - 2);
    return blend(stops[i], stops[i + 1], clamp(t - i));
  }

  /** The whole shared line, with any shape for the part upriver. */
  function lineIn(c: Camera, middle: Pt[]): Pt[] {
    const [n, m, s] = [north, middle, south].map((l) => l.map((p) => put(c, p)));
    const [first, last] = [n[0], s[s.length - 1]];
    const out = (p: Pt): Pt => [Math.min(-80, p[0] - 200), p[1]];
    // The ring meets the straight parts within a few hundred metres. These joins close the gap.
    return joinParts([[out(first), first], [...n.slice(0, -1), m[0]], m, [m[m.length - 1], ...s.slice(1)], [last, out(last)]], SHARES);
  }
  const middleNow = () => (real >= 1 ? upriver : mix(resample(swept, 600), resample(upriver, 600), real));

  return {
    place: { lon: -15.2, lat: 13.45 },
    scale: (t) => 1000 / cameraAt(t).k,
    frames: () => {
      const lines = [still[0], lineIn(sailCamera(), middleNow()), twang(still[1]), still[2]];
      return lines.map((line) => ({ line, solid: SOLID }));
    },
    sign: () => border.map(([x, y]) => [x, -y]),

    layout(v: View) {
      view = v;
      const f = v.focus;
      whole = frameBox(-16.95, -13.68, 13.42);
      bridgeView = v.wide ? frameBox(-16.95, -13.45, 13.42) : frameBox(-16.55, -13.45, 13.42);
      // The balls fly up and down the screen, so the height decides how close we get.
      const k = Math.min(f.h * 0.36, 230) / REACH;
      cannonView = { k, x: f.x + f.w / 2 - post[0] * k, y: f.y + f.h / 2 + post[1] * k };
      shipSize = v.wide ? 0.95 : 0.7;
      still = [whole, cannonView, bridgeView].map((c) => lineIn(c, upriver));
      redraw();
    },

    draw(t: number) {
      const c = cameraAt(t);
      cameraNow = c;
      const wide = view.wide;
      show(scene, presence(t, STEPS));
      const shoreline = coast.map((p) => put(c, p));
      const end = shoreline[shoreline.length - 1];
      // Past the ends of the measured coast, the sea carries on the way the coast really goes: north-west and south.
      const off = Math.min(-90, shoreline[0][0] - 2000);
      const up: Pt = put(c, [coast[0][0] - 90, coast[0][1] + 260]);
      const down: Pt = [end[0], end[1] + 1200];
      sea(toPath([[off, up[1]], up, ...shoreline, down, [off, down[1]]], true));
      set(shore, { d: toPath(shoreline) });
      const holes = islands.map((r) => path(c, r, true)).join('');
      const bank = river.map((r) => path(c, r, true)).join('') + holes;
      stream(bank);
      set(banks, { d: bank, 'stroke-width': 1 });

      const at = (node: SVGTextElement, lon: number, lat: number, dx = 0, dy = 0) => {
        const [x, y] = put(c, toKm([lon, lat]));
        set(node, { x: x + dx, y: y + dy });
      };
      show(names, fade(t, -0.4, 0, 0.05, 0.4));
      // On a phone the country is thinner than its own name, so the name hangs below it on a pointer.
      if (wide) at(gambia, -16.17, 13.215, 0, -4);
      else at(gambia, -15.75, 12.8);
      const [px, py] = put(c, toKm([-15.95, 13.22]));
      set(pointer, { d: wide ? '' : toPath([[px, py], [px, put(c, toKm([0, 12.8]))[1] - 18]]) });
      at(senegalNorth, -15.0, 14.05, 0, wide ? -20 : 0);
      at(senegalSouth, wide ? -15.0 : -14.5, 12.8);
      at(atlantic, -17.05, 13.38);
      // Only where the sea still shows next to the card.
      const card = clamp(view.W * 0.05, 20, 80) + Math.min(384, view.W * 0.33) + 20;
      show(atlantic, wide && put(c, toKm([-17.05, 13.38]))[0] > card + 44 ? 1 : 0);

      // Between the voyage and the cannon, the boat sails to its post.
      const s = lerp(sailed, POST, smooth(clamp(t - 1)));
      const here = voyage.at(s);
      const spot = put(c, here);
      show(boatLayer, fade(t, 0.5, 0.9, 2.1, 2.5));
      boatLayer.style.pointerEvents = t > 0.7 && t < 1.3 ? '' : 'none';
      grip.place(spot);
      const ahead = voyage.at(s + 6)[0] - voyage.at(s - 6)[0];
      const size = lerp(shipSize * lerp(1, 0.8, real), shipSize * (wide ? 1.7 : 1.5), clamp(t - 1));
      set(hull, { transform: `scale(${ahead < -1.5 ? -size : size} ${size})` });

      show(sail, fade(t, 0.6, 0.95, 1.05, 1.4));
      const round = Array.from({ length: 73 }, (_, i): Pt => [here[0] + REACH * Math.cos((i * Math.PI) / 36), here[1] + REACH * Math.sin((i * Math.PI) / 36)]);
      set(ring, { d: path(c, round, true) });

      show(guns, fade(t, 1.6, 1.95, 2.05, 2.4));
      const land = clamp(flight);
      const boom = clamp(flight - 1);
      shots.forEach((shot, i) => {
        const goalSpot = put(c, targets[i]);
        const side = i ? 1 : -1;
        const from: Pt = [spot[0], spot[1] - (i ? 0 : 14)];
        // Seen from above, with a sideways bulge that reads as an arc.
        const fly = (u: number): Pt => {
          const lift = 4 * u * (1 - u);
          return [lerp(from[0], goalSpot[0], u) + lift * c.k * 2.6, lerp(from[1], goalSpot[1], u)];
        };
        const [mx, my] = [lerp(spot[0], goalSpot[0], 0.62), lerp(spot[1], goalSpot[1], 0.62)];
        set(shot.reach, { d: toPath([[spot[0], spot[1]], goalSpot]) });
        set(shot.label, { x: mx - 8, y: my + 5, style: 'text-anchor: end' });
        const steps = Math.ceil(land * 30);
        set(shot.trail, { d: toPath(Array.from({ length: steps + 1 }, (_, n) => fly((land * n) / (steps || 1)))) });
        show(shot.trail, flight > 0 && flight < 2 ? 1 - boom : 0);
        const p = fly(land);
        set(shot.ball, { cx: p[0], cy: p[1], r: 5 + 16 * land * (1 - land) });
        show(shot.ball, flight > 0 ? 1 : 0);
        shot.puff.forEach((n, j) => {
          const a = ((j - 2) / 2) * 1.35;
          const out = 34 * (1 - (1 - boom) ** 3);
          set(n, { cx: goalSpot[0] + Math.sin(a) * out, cy: goalSpot[1] + side * Math.cos(a) * out * 0.8, r: 4 + 11 * Math.sin(Math.PI * Math.min(1, boom * 0.9 + 0.1)) });
          show(n, boom > 0 && boom < 1 ? 1 - boom ** 3 : 0);
        });
      });

      show(roads, fade(t, 2.6, 2.95, 3.1, 3.5));
      set(longWay, { d: path(c, detour) });
      const [n, m] = [direct[0], direct[direct.length - 1]];
      set(shortWay, { d: path(c, [[n[0] - 6, n[1] + 26], ...direct, [m[0] + 5, m[1] - 26]]) });
      const [bx, by] = put(c, BRIDGE);
      set(bridgeBed, { d: `M${bx - 5} ${by - 7}h10v14h-10z` });
      const sign: Pt = [bx - (wide ? 88 : 68), put(c, toKm([0, 13.5933]))[1] - (wide ? 30 : 22)];
      set(bridgeText, { x: sign[0], y: sign[1] - 6 });
      set(bridgePointer, { d: toPath([sign, [bx - 9, by - 5]]) });
      const low = put(c, detour.reduce((a, b) => (b[1] < a[1] ? b : a)));
      set(roundText, { x: low[0], y: low[1] + (wide ? 24 : 18) });
      at(senegalUp, -14.9, 14.1);
      at(senegalDown, -15.1, 12.75);
      const load = wide ? 1 : 0.8;
      [direct, detour].forEach((road, i) => {
        const u = clamp((race * longKm) / (i ? longKm : shortKm)) * (road.length - 1);
        const j = Math.min(road.length - 2, Math.floor(u));
        const [x, y] = put(c, mix([road[j]], [road[j + 1]], u - j)[0]);
        const back = i === 1 && road[j + 1][0] < road[j][0] - 0.05;
        set(lorries[i], { transform: `translate(${x} ${y + 4}) scale(${back ? -load : load} ${load})` });
      });
    },
  };
};
