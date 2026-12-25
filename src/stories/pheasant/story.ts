import './style.css';
import { onFrame, siteTime } from '../../clock.ts';
import { clamp, joinParts, lerp, resample, toPath, type Pt } from '../../geo.ts';
import { byId, calm, el, fade, set, show, tween, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { dateOf, dayOf, firstOf, inCharge, MONTHS, YEAR } from './rules.ts';
import raw from './shape.json';

type Ring = Pt[];
const D = raw as unknown as Record<'west' | 'north' | 'south' | 'east' | 'island' | 'river', Ring> & { islets: Ring[] };

// Everything is in metres east and north of the middle of the island.
const M = 111_195;
const [LON, LAT] = [-1.7655, 43.3428];
const SQUASH = Math.cos((LAT * Math.PI) / 180);
const metres = (p: Pt): Pt => [(p[0] - LON) * SQUASH * M, (p[1] - LAT) * M];

const [WEST, EAST, ISLAND, RIVER] = [D.west, D.east, D.island, D.river].map((r) => r.map(metres));
const ISLETS = D.islets.map((r) => r.map(metres));
/** The two shores of the island, point against point, so the border can leap from one to the other. */
const N = 420;
const [NORTH, SOUTH] = [D.north, D.south].map((r) => resample(r.map(metres), N));
/** Shares of the line: the river below the island, the island, the river above it. */
const SHARES = [15, 70, 15];

/** The pavilion stands on the island's long axis, turned the same way. */
const MIDDLE: Pt = [3, 2];
const TURN = 19.5;
const along = (u: number): Pt => [MIDDLE[0] + u * Math.cos((TURN * Math.PI) / 180), MIDDLE[1] + u * Math.sin((TURN * Math.PI) / 180)];
const LENGTHWAYS: Pt[] = [NORTH[0], along(-32), along(32), [76, 30], NORTH[N - 1]];

/** Simple drawings, in pixels, standing on [0, 0]. Each one is a class and a path. */
type Drawing = [cls: string, d: string][];
const TREE: Drawing = [['', 'M0 0V-16'], ['paper', 'M0-13C-13-13-15-29-9-39C-5-47 5-47 9-39C15-29 13-13 0-13Z'], ['', 'M0-13V-31M0-20L6-27M0-24L-5-30']];
const MONUMENT: Drawing = [
  ['paper', 'M-17 0V-6H17V0ZM-12-6V-12H12V-6Z'],
  ['paper', 'M-8-12L-7-40L0-47L7-40L8-12Z'],
  ['', 'M-3-34H3M-3.5-28H3.5M-4-22H4'],
];
const COW: Drawing = [
  ['', 'M-30-34C-37-31-34-20-37-13'],
  ['', 'M-25-16V0M-17-15V0M11-15V0M19-16V0'],
  ['paper', 'M-30-32C-30-37-26-39-21-38C-10-36 4-36 14-39C20-41 25-38 28-32L41-9C43-5 37-2 34-5L22-18C20-14 16-13 12-13H-22C-29-14-31-24-30-32Z'],
  ['solid', 'M-17-37.5C-19-28-11-23-5-26C1-29 0-35 0-36.7C-6-36.6-12-37-17-37.5ZM8-13C5-22 13-25 16-20C18-17 18-15 17-13.8C14-13 11-13 8-13ZM-30-25C-25-25-23-19-25-14.5C-29-17-30.5-21-30-25Z'],
  ['', 'M27-34C28-41 33-42 36-40M23-36L17-32'],
];
const DUCK: Drawing = [
  ['paper', 'M-13-7C-16 0-8 4 1 4C10 4 16-1 18-11C12-7 5-8 0-9C-4-10-5-12-4-16C-3-24-14-25-15-17L-21-14L-14-12C-13-10-12-9-13-7Z'],
  ['', 'M-1-4C3-1 8-2 11-5M-19 8H-5M1 8H18'],
];
const PHEASANT: Drawing = [
  ['ghost', 'M-43-47L-36-50C-35-58-24-58-22-49C-21-42-23-38-19-35C-8-36 8-37 19-29L78-41L21-18C13-9-3-6-13-9C-25-12-31-22-30-33C-30-40-32-43-36-45Z'],
  ['ghost', 'M-12-26C-3-17 9-18 18-27M-31-36L-21-38M-9-8V0M0-8V0'],
];
const BOAT: Drawing = [
  ['paper', 'M-34-9H34C32 0 27 6 20 6H-23C-29 5-32-1-34-9Z'],
  ['paper', 'M-13-9V-25H7V-9'],
  ['', 'M-8-19H2M-20-9V-45M-42 12H-24M-14 12H18M26 12H40'],
];
const PENNANT = 'M-20-45H-46L-39-38L-46-31H-20Z';

/** Mazarin and Haro's pavilion, seen from above. In metres, with the border along y = 0. */
const PILES = [-62, -54, -46, -38, -30, 29, 37, 45].map((y) => `M-3.4 ${y}H3.4`).join('');
const PLANKS = [[-70, -13], [13, 55]].map(([a, b]) => `M-1.9 ${a}V${b}H1.9V${a}Z`).join('');
const TREADS = [[-68, -14], [15, 54]].map(([a, b]) => Array.from({ length: Math.floor((b - a) / 2.6) }, (_, i) => `M-1.9 ${a + i * 2.6}H1.9`).join('')).join('');
const WALLS = 'M-1.9-13H-30V13H-1.9M1.9 13H30V-13H1.9M-12-13V-9M-12-5V5M-12 9V13M12-13V-9M12-5V5M12 9V13';
const TABLE = 'M-7-2.4H7V2.4H-7Z';
/** The two ministers, face to face across the table: a cardinal's hat with its cords, and a hat with a plume. */
const round = (y: number, r: number) => `M${-r} ${y}A${r} ${r} 0 1 1 ${r} ${y}A${r} ${r} 0 1 1${-r} ${y}Z`;
const COATS = [-7.6, 7.6].map((y) => `M-5.2 ${y}C-5.2 ${y - 3.6} 5.2 ${y - 3.6} 5.2 ${y}C5.2 ${y + 3.6}-5.2 ${y + 3.6}-5.2 ${y}Z`).join('');
const HATS = round(-7, 3.1) + round(7, 3.1);
const CROWNS = `${round(-7, 1.4)}${round(7, 1.4)}M-3-6.4C-4.4-5-3.4-3.6-4.8-3M3-6.4C4.4-5 3.4-3.6 4.8-3`;
const PLUME = 'M1.2 7.6C3.4 9.6 6.4 9 7.2 5.6C5.4 6.6 3.4 6 1.2 7.6Z';

export const create: CreateStory = ({ under, over, redraw }) => {
  const today = dayOf(new Date());
  /** 0: the border follows the south shore, and the island is on the French side. 1: the north shore, Spanish side. */
  const sideOn = (day: number) => (inCharge(day) === 'Spain' ? 1 : 0);
  const now = sideOn(today);

  // The line colours both sides. The river covers everything but the island, so the island stands out.
  const scene = el('g', {}, under);
  const flow = water(scene, 'shallows');
  const banks = el('path', { class: 'coast' }, scene);
  // Patterns take their inks from where they stand, so this one lives inside the story's own layer.
  const stripes = el('pattern', { id: 'pheasant-stripes', width: 26, height: 26, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, el('defs', {}, scene));
  el('rect', { class: 'fill-a', width: 26, height: 26 }, stripes);
  el('rect', { class: 'fill-b', width: 13, height: 26 }, stripes);
  const shared = el('path', { fill: 'url(#pheasant-stripes)' }, scene);
  const france = el('text', { class: 'country' }, scene, 'France');
  const spain = el('text', { class: 'country' }, scene, 'Spain');
  const river = el('text', { class: 'water' }, scene, 'Bidasoa');
  const dates = [0, 1].map(() => el('text', { class: 'pheasant-date' }, scene));

  const sketch = (parent: Element, drawing: Drawing) => {
    const g = el('g', {}, parent);
    for (const [cls, d] of drawing) el('path', { class: `pheasant-pen ${cls}`, d }, g);
    return g;
  };
  // Where each drawing stands, in metres.
  const woods = el('g', {}, over);
  const standing: [SVGGElement, Pt][] = [
    [sketch(woods, TREE), [-58, -27]],
    [sketch(woods, TREE), [80, 20.5]],
    [sketch(woods, TREE), [66, 15]],
    [sketch(woods, MONUMENT), [49, 9]],
  ];
  const animals = el('g', {}, over);
  standing.push(
    [sketch(animals, COW), [-33, -22]],
    [sketch(animals, PHEASANT), [5, -11]],
    [sketch(animals, DUCK), [-66, 22]],
    [sketch(animals, DUCK), [-49, 32]],
    [sketch(animals, DUCK), [-32, 27]],
  );
  const patrol = sketch(over, BOAT);
  el('path', { class: `pheasant-pen ${now ? 'flag-b' : 'flag-a'}`, d: PENNANT }, patrol);

  // The table lies under the border, so the border runs right across it.
  const floor = el('g', {}, under);
  const pavilion = el('g', {}, over);
  const pen = (parent: Element, cls: string, d: string) => el('path', { class: `pheasant-pen ${cls}`, d }, parent);
  pen(floor, 'paper', TABLE);
  pen(pavilion, 'wall', PILES);
  pen(pavilion, 'paper', PLANKS);
  pen(pavilion, '', TREADS);
  pen(pavilion, 'wall', WALLS);
  pen(pavilion, 'solid', COATS);
  pen(pavilion, 'paper', HATS);
  pen(pavilion, '', CROWNS);
  pen(pavilion, 'paper', PLUME);
  const names = [el('text', { class: 'small' }, over, 'Mazarin'), el('text', { class: 'small' }, over, 'De Haro')];

  let view: View;
  /** Two looks at the same map: the whole island, and close up. */
  let looks: { s: number; x: number; y: number }[] = [];
  let shown = -1;
  let fixed: Pt[][] = [];

  const at = (look: { s: number; x: number; y: number }) => (p: Pt): Pt => [look.x + p[0] * look.s, look.y - p[1] * look.s];
  const lookAt = (z: number) => {
    const [a, b] = looks;
    return { s: lerp(a.s, b.s, z), x: lerp(a.x, b.x, z), y: lerp(a.y, b.y, z) };
  };
  const zoom = (t: number) => clamp(1 - Math.abs(t - 2));

  // The leap. The border is a row of springs from one shore to the other, let go one after the other, like a rope.
  const SPRINGS = 40;
  const pull = Array.from({ length: SPRINGS + 1 }, () => ({ at: now, speed: 0 }));
  let orders = [{ time: -1e9, side: now }];
  let running = false;
  let last = 0;
  const shore = (side: (k: number) => number): Pt[] =>
    NORTH.map((p, i) => {
      const s = side(i / (N - 1));
      return [lerp(SOUTH[i][0], p[0], s), lerp(SOUTH[i][1], p[1], s)];
    });
  const rope = () =>
    shore((k) => {
      const i = Math.min(Math.floor(k * SPRINGS), SPRINGS - 1);
      return lerp(pull[i].at, pull[i + 1].at, k * SPRINGS - i);
    });
  function leap(time: number) {
    const steps = clamp(Math.ceil((time - last) / 4), 1, 16);
    let busy = false;
    pull.forEach((spring, i) => {
      let goal = 0;
      for (let k = 1; k <= steps; k++) {
        const due = lerp(last, time, k / steps) - (i / SPRINGS) * 200;
        goal = orders.findLast((o) => o.time <= due)!.side;
        spring.speed += ((goal - spring.at) * 330 - spring.speed * 17) * 0.004;
        spring.at += spring.speed * 0.004;
      }
      if (goal !== orders.at(-1)!.side || Math.abs(goal - spring.at) > 0.002 || Math.abs(spring.speed) > 0.02) busy = true;
      else Object.assign(spring, { at: goal, speed: 0 });
    });
    last = time;
    running = busy;
    if (busy) onFrame(leap);
    else orders = orders.slice(-1);
    redraw();
  }
  function send(side: number) {
    if (orders.at(-1)!.side === side) return false;
    const time = siteTime();
    orders.push({ time, side });
    if (calm.matches) {
      for (const spring of pull) Object.assign(spring, { at: side, speed: 0 });
      orders = orders.slice(-1);
    } else if (!running) {
      running = true;
      last = time;
      onFrame(leap);
    }
    return true;
  }

  const slider = byId<HTMLInputElement>('pheasant-day');
  const result = byId('pheasant-result');
  let jumps = 0;
  function pick(day: number, byHand: boolean) {
    const date = dateOf(day);
    if (send(sideOn(day)) && byHand) jumps++;
    for (const node of dates) node.textContent = date;
    slider.setAttribute('aria-valuetext', date);
    const text = `${date}: ${inCharge(day)} is in charge.`;
    result.textContent = jumps >= 4 ? `${text} That's ${jumps} jumps, or about ${jumps / 2} years of real time.` : text;
    redraw();
  }
  slider.addEventListener('input', () => pick(Number(slider.value), true));
  byId('pheasant-today').addEventListener('click', () => {
    jumps = 0;
    const from = Number(slider.value);
    tween(from, today, 700, (v) => {
      slider.value = String(Math.round(v));
      pick(Math.round(v), false);
    });
  });
  const months = byId('pheasant-months');
  const percent = (day: number) => `${(100 * day) / (YEAR - 1)}%`;
  for (const [from, to, ink] of [[0, 1, 'a'], [1, 7, 'b'], [7, 12, 'a']] as const) {
    const bar = document.createElement('i');
    bar.className = ink;
    bar.style.left = percent(firstOf(from));
    bar.style.width = percent(Math.min(firstOf(to), YEAR - 1) - firstOf(from));
    months.append(bar);
  }
  MONTHS.forEach((name, i) => {
    const mark = document.createElement('span');
    mark.textContent = name[0];
    mark.style.left = percent(firstOf(i) + 15);
    months.append(mark);
  });
  slider.value = String(today);
  pick(today, false);

  /** The river's part of the line, from the island outwards, stopped just past the edge of the screen. */
  function cut(line: Pt[]): Pt[] {
    const out = line.findIndex(([x, y]) => x < -70 || x > view.W + 70 || y < -70 || y > view.H + 70);
    return out < 0 ? line : line.slice(0, out + 1);
  }
  const whole = (look: (typeof looks)[number], middle: Pt[]) => {
    const to = at(look);
    return joinParts([cut([...WEST].reverse().map(to)).reverse(), middle.map(to), cut(EAST.map(to))], SHARES);
  };

  /** Puts the whole map in place, z of the way from far to near. */
  function arrange(z: number) {
    if (z === shown) return;
    shown = z;
    const look = lookAt(z);
    const to = at(look);
    const path = (r: Ring) => toPath(r.map(to), true);
    const island = path(ISLAND);
    const channel = [RIVER, ...ISLETS].map(path).join('');
    flow(channel + island);
    set(banks, { d: channel + island });
    set(shared, { d: island });
    const { wide } = view;
    const put = (node: SVGTextElement, far: Pt, near: Pt) => {
      const [x, y] = to([lerp(far[0], near[0], z), lerp(far[1], near[1], z)]);
      set(node, { x, y });
    };
    put(france, [-60, 84], wide ? [-55, 72] : [-46, 64]);
    put(spain, wide ? [60, -72] : [50, -72], wide ? [55, -60] : [44, -52]);
    put(river, wide ? [-122, -66] : [-78, -56], wide ? [-122, -66] : [-78, -56]);
    const size = clamp(looks[0].s / 2.68, 0.62, 1.5);
    for (const [node, p] of standing) set(node, { transform: `translate(${to(p)}) scale(${size})` });
    const [cx, cy] = to(MIDDLE);
    const turned = `translate(${cx} ${cy}) rotate(${-TURN})`;
    for (const node of [floor, pavilion]) set(node, { transform: `${turned} scale(${look.s})` });
    names.forEach((node, i) => set(node, { transform: `${turned} translate(${(i ? 21 : -21) * look.s} ${(i ? 7 : -7) * look.s + 5})` }));
  }

  return {
    place: { lon: LON, lat: LAT },
    scale: (t) => 1 / lookAt(zoom(t)).s,
    frames: () => [fixed[0], whole(looks[0], rope()), fixed[1], fixed[0]].map((line) => ({ line })),
    sign: () => {
      // Along the shore, back along the other one, and along the first again. The island keeps today's colour.
      const [first, back] = now ? [SOUTH, NORTH] : [NORTH, SOUTH];
      const near = (line: Pt[]) => line.filter((p) => Math.abs(p[0]) < 235);
      return [...near(WEST), ...first, ...[...back].reverse(), ...first, ...near(EAST)].map(([x, y]) => [x, -y]);
    },

    layout(v: View) {
      view = v;
      const f = v.focus;
      const [cx, cy] = [f.x + f.w / 2, f.y + f.h / 2];
      const far = Math.min(f.w / (v.wide ? 300 : 236), f.h / 230);
      const near = Math.min(f.w / 120, f.h / (v.wide ? 138 : 124));
      looks = [{ s: far, x: cx + 2 * far, y: cy + 5 * far }, { s: near, x: cx, y: cy + 9 * near }];
      fixed = [whole(looks[0], shore(() => now)), whole(looks[1], resample(LENGTHWAYS, N))];
      shown = -1;
      const to = at(looks[0]);
      const [north, south] = [to([v.wide ? -50 : -48, 101]), to([v.wide ? 60 : 48, v.wide ? -106 : -101])];
      set(dates[0], { x: north[0], y: north[1] });
      set(dates[1], { x: south[0], y: south[1] });
    },

    draw(t: number) {
      arrange(zoom(t));
      show(scene, presence(t, 4));
      show(river, view.wide ? fade(t, -0.4, 0, 1.05, 1.4) + fade(t, 2.6, 3) : fade(t, -0.4, 0, 1.05, 1.4));
      show(woods, fade(t, -0.4, -0.05, 1.05, 1.4) + fade(t, 2.6, 2.95, 3.1, 3.5));
      show(animals, fade(t, -0.4, -0.05, 0.1, 0.5));
      const dated = fade(t, 0.55, 0.95, 1.05, 1.4);
      const spanish = clamp(pull.reduce((sum, p) => sum + p.at, 0) / pull.length);
      show(dates[0], dated * (1 - spanish));
      show(dates[1], dated * spanish);
      // On a short phone the date takes the place of the name.
      show(france, !view.wide && view.focus.h < 310 ? 1 - dated * (1 - spanish) : 1);
      const court = fade(t, 1.6, 1.98, 2.02, 2.4);
      for (const node of [floor, pavilion]) show(node, court);
      for (const node of names) show(node, view.wide ? court : 0);
      show(shared, fade(t, 2.5, 2.95));
      // The patrol comes up the river as the page turns, and stops in the water of whoever is on duty.
      const duty = fade(t, 2.4, 3, 3.05, 3.5);
      show(patrol, clamp(duty * 4));
      const post: Pt = now ? [-78, -53] : [-12, 32];
      const [x, y] = at(looks[0])(post);
      set(patrol, { transform: `translate(${x - (1 - clamp(t - 2)) * 260} ${y}) scale(${clamp(looks[0].s / 2.68, 0.62, 1.5)})` });
    },
  };
};
