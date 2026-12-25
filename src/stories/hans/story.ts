import './style.css';
import { onFrame } from '../../clock.ts';
import { clamp, dist, joinParts, lerp, POINTS, toPath, type Pt } from '../../geo.ts';
import { byId, calm, el, fade, set, show, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { BOTTLE, makeBottle, makeFlag, makeHelicopter } from './drawings.ts';
import { across, away, flagAfter, hook, newFlag, oldFlag, sayVisit, spread, SWAP, turnOf, VISIT, type Side } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as Record<'island' | 'land' | 'south' | 'north' | 'canada' | 'greenland', Pt[]> & { islands: Pt[][] };
const LON = -66.4539;
const LAT = 80.8267;
const EARTH = 6371;
const rad = (v: number) => (v * Math.PI) / 180;

/** Kilometres east and south of the island, seen from straight above it. This far north, a flat grid of degrees would bend. */
function km([lon, lat]: Pt): Pt {
  const [turn, up, mid] = [rad(lon - LON), rad(lat), rad(LAT)];
  return [EARTH * Math.cos(up) * Math.sin(turn), -EARTH * (Math.cos(mid) * Math.sin(up) - Math.sin(mid) * Math.cos(up) * Math.cos(turn))];
}
const [ISLAND, LAND, SOUTH, NORTH, CANADA, GREENLAND] = [D.island, D.land, D.south, D.north, D.canada, D.greenland].map((l) => l.map(km));
const ISLETS = D.islands.map((r) => r.map(km));
const further = ([x, y]: Pt, dx: number, dy: number): Pt => [x + dx * 160, y + dy * 160];
/** The strait. Past the ends of the measured coast it carries on roughly the way the real coast goes. */
const STRAIT = [
  further(CANADA[0], -0.8, 0.6), ...CANADA, further(CANADA[CANADA.length - 1], 0.7, -0.7),
  further(GREENLAND[GREENLAND.length - 1], 0.8, -0.6), ...[...GREENLAND].reverse(), further(GREENLAND[0], 0.5, 0.86),
];
/** The line comes up from the south, crosses the island, and carries on north. */
const SHARES = [420, 360, 420];
const POLE = km([-66.4525, 80.8244]);
const HALVES: Pt[] = [km([-66.4812, 80.8254]), km([-66.4355, 80.8243])];
const STEPS = 3;
/** One visit takes this long, in milliseconds. */
const TRIP = 4400;

/** Where the island is on the screen, and pixels per kilometre. */
type Camera = { x: number; y: number; k: number };
const at = (c: Camera) => ([x, y]: Pt): Pt => [c.x + x * c.k, c.y + y * c.k];

export const create: CreateStory = ({ under, over, defs, redraw }) => {
  let view: View;
  let cameras: Camera[] = [];
  let size = 1;
  /** Which step the page is at. The line follows it, so the map and the line zoom as one. */
  let now = 0;

  const scene = el('g', {}, under);
  const sea = water(scene, 'shallows');
  const coast = el('path', { class: 'coast' }, scene);

  // While nobody agrees whose it is, the island lies on top of the line, in the colour of the last flag.
  const whole = el('g', {}, over);
  const before = el('path', {}, whole);
  const after = el('path', { 'clip-path': 'url(#hans-spread)' }, whole);
  const spreading = el('circle', {}, el('clipPath', { id: 'hans-spread' }, defs));
  const shore = el('path', { class: 'coast' }, whole);
  const who = el('text', { class: 'hans-who' }, over, '?');

  const names = el('g', {}, over);
  const canada = el('text', { class: 'country' }, names, 'Canada');
  const greenland = el('text', { class: 'country' }, names, 'Greenland');
  const spotted = el('g', {}, over);
  const ring = el('circle', { class: 'hole' }, spotted);
  const islandName = el('text', { class: 'place' }, spotted, 'Hans Island');

  // The visits.
  const camp = el('g', {}, over);
  const flags = { ca: makeFlag(camp, 'ca'), gl: makeFlag(camp, 'gl') };
  const bottles = { ca: makeBottle(camp, 'ca'), gl: makeBottle(camp, 'gl') };
  const rope = el('path', { class: 'measure' }, camp);
  const helicopter = makeHelicopter(camp);
  // And the end of it: a flag and a bottle on each half.
  const peace = el('g', {}, over);
  const halves = (['ca', 'gl'] as Side[]).map((side) => {
    const node = el('g', {}, peace);
    set(makeBottle(node, side), { transform: 'translate(-28 0)' });
    makeFlag(node, side).raise(1);
    return node;
  });

  const [button, result] = [byId<HTMLButtonElement>('hans-turn'), byId('hans-result')];
  let visits = 0;
  /** How far along the latest visit is. 1 means it's over. */
  let p = 1;
  let waiting = 0;
  let spin = 0;
  let said = true;

  function offer() {
    const next = turnOf(visits + waiting);
    button.className = next === 'ca' ? 'a' : 'b';
    button.textContent = next === 'ca' ? "Canada's turn" : "Denmark's turn";
  }
  function say() {
    said = true;
    result.textContent = sayVisit(visits);
  }
  function start() {
    visits++;
    p = calm.matches ? 1 : 0;
    said = false;
    if (p) say();
    else onFrame((time) => fly(time));
    offer();
    redraw();
  }
  function fly(then: number) {
    onFrame((time) => {
      const passed = Math.min(50, time - then);
      const gone = Math.abs(now - 1) > 0.7 || over.style.display === 'none';
      if (gone) waiting = 0;
      // With another visitor waiting, they hurry up.
      p = gone ? 1 : Math.min(1, p + (passed / TRIP) * (waiting ? 2.2 : 1));
      spin += passed * 0.031;
      if (!said && p >= SWAP) say();
      redraw();
      if (p < 1) return fly(time);
      offer();
      if (!waiting) return;
      waiting--;
      start();
    });
  }
  button.addEventListener('click', () => {
    if (p === 1) return start();
    waiting = Math.min(waiting + 1, 3);
    offer();
  });

  const cameraAt = (t: number): Camera => {
    const c = clamp(t, 0, STEPS - 1);
    const i = Math.min(STEPS - 2, Math.floor(c));
    const [a, b, s] = [cameras[i], cameras[i + 1], c - i];
    return { x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s), k: Math.exp(lerp(Math.log(a.k), Math.log(b.k), s)) };
  };

  /** The line on this map. Both ends stop at the first corner past the edge of the screen. */
  function lineIn(c: Camera): Pt[] {
    const cut = (part: Pt[]) => {
      const out = part.findIndex(([x, y]) => x < -80 || x > view.W + 80 || y < -80 || y > view.H + 80);
      return out < 0 ? part : part.slice(0, out + 1);
    };
    const to = at(c);
    return joinParts([cut([...SOUTH].reverse().map(to)).reverse(), LAND.map(to), cut(NORTH.map(to))], SHARES);
  }

  function visit(c: Camera) {
    const foot = at(c)(POLE);
    const [was, is] = [flagAfter(visits - 1), flagAfter(visits)];
    const reach = Math.max(...ISLAND.map((q) => dist(q, POLE))) * c.k;
    before.setAttribute('class', was ? `fill-${was === 'ca' ? 'a' : 'b'}` : 'hans-blank');
    after.setAttribute('class', is === 'ca' ? 'fill-a' : 'fill-b');
    set(spreading, { cx: foot[0], cy: foot[1], r: is ? spread(p) * reach * 1.02 : 0 });

    const put = (node: Element, [x, y]: Pt) => set(node, { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size})` });
    for (const side of ['ca', 'gl'] as Side[]) {
      const up = side === is ? newFlag(p) : side === was ? oldFlag(p) : 0;
      put(flags[side].node, foot);
      flags[side].raise(up);
      // The pole belongs to whichever flag is on it.
      show(flags[side].node, side === is ? +(p >= SWAP) : side === was ? +(p < SWAP) : 0);
    }

    // The new bottle goes down on one side of the pole, and the old one is on the other.
    const spot = (n: number): Pt => [foot[0] + (n % 2 ? -38 : 42) * size, foot[1] + 6 * size];
    const [fresh, old] = [spot(visits), spot(visits - 1)];
    const flying = p < 1 && is;
    const off = away(p);
    const outside = is === 'ca' ? -150 * size : view.W + 150 * size;
    const high = foot[1] - 190 * size;
    const over: Pt = [lerp(lerp(fresh[0], old[0], across(p)), outside, off), high - off * 46 * size + Math.sin(spin * 0.16) * 2.5 * size];
    const top = lerp(over[1] + 26 * size, fresh[1] - BOTTLE * size, hook(p));
    if (is) {
      put(bottles[is], p < VISIT.down ? [over[0], top + BOTTLE * size] : fresh);
      show(bottles[is], 1);
      const other = is === 'ca' ? 'gl' : 'ca';
      put(bottles[other], p < VISIT.over ? old : [over[0], top + BOTTLE * size]);
      show(bottles[other], was && p < 1 ? 1 : 0);
    } else for (const b of Object.values(bottles)) show(b, 0);
    show(rope, flying ? 1 : 0);
    show(helicopter.node, flying ? 1 : 0);
    if (!flying) return;
    set(rope, { d: `M${over}L${over[0]} ${top}` });
    put(helicopter.node, over);
    // In towards the island, and out again the other way round.
    const inward = is === 'ca' ? 1 : -1;
    const turn = clamp((p - VISIT.over) / (VISIT.up - VISIT.over));
    const speed = off * (1 - off) * 4;
    helicopter.pose(is, inward * lerp(1, -1, turn) || 0.01, inward * (p < 0.5 ? 1 : -1) * speed * 7, spin);
  }

  return {
    place: { lon: LON, lat: LAT },
    scale: (t) => 1000 / cameraAt(t).k,
    // Steps next to where we are share one line, so the view zooms in evenly.
    frames: () => [0, 1, 2].map((step) => ({ line: lineIn(cameraAt(Math.abs(step - now) < 1 ? now : step)), solid: [0, POINTS] })),
    // Lying on its side: in from the south, round the west, back along the border, round the east, and out to the north.
    sign: () => {
      const s = ISLAND.reduce((best, q, i) => (dist(q, LAND[0]) < dist(ISLAND[best], LAND[0]) ? i : best), 0);
      const [east, west] = [ISLAND.slice(0, s + 1), [...ISLAND.slice(s), ISLAND[0]]];
      const [south, north] = [LAND[0], LAND[LAND.length - 1]];
      const round: Pt[] = [[south[0], south[1] + 0.4], south, ...west, ...[...LAND].reverse(), ...[...east].reverse(), north, [north[0], north[1] - 0.4]];
      return round.map(([x, y]): Pt => [-y, x]);
    },

    layout(v: View) {
      view = v;
      const f = v.focus;
      const [cx, cy] = [f.x + f.w / 2, f.y + f.h / 2];
      const far = v.wide ? Math.min(f.w, f.h * 1.1) / 70 : Math.min(f.w, f.h) / 48;
      const near = Math.min(f.w * 0.72, f.h * (v.wide ? 0.68 : 0.72)) / 1.38;
      const close = { x: cx, y: cy + (v.wide ? 0.02 : 0.05) * f.h, k: near };
      cameras = [{ x: cx, y: cy, k: far }, close, close];
      size = v.wide ? clamp(near / 260, 0.8, 1.7) : clamp(near / 250, 0.5, 0.85);

      set(ring, { cx, cy, r: v.wide ? 24 : 15 });
      set(islandName, { x: cx + (v.wide ? 84 : 66), y: cy + (v.wide ? 30 : 26) });
      const mark = at(close)([0.02, 0]);
      set(who, { x: mark[0], y: mark[1] + (v.wide ? 38 : 22) });
      halves.forEach((node, i) => {
        const [x, y] = at(close)(HALVES[i]);
        set(node, { transform: `translate(${x} ${y + 20 * size}) scale(${size * 0.92})` });
      });
      redraw();
    },

    draw(t: number) {
      const here = clamp(t, 0, STEPS - 1);
      if (Math.abs(here - now) > 1e-5) {
        now = here;
        redraw();
      }
      const c = cameraAt(here);
      const to = at(c);
      const path = (r: Pt[]) => toPath(r.map(to), true);
      const island = path(ISLAND);
      show(scene, presence(t, STEPS));
      // Close up, the coasts are far off the screen and there is only sea.
      const open = 16 * c.k > view.W + view.H;
      const rest = open ? '' : ISLETS.map(path).join('');
      sea((open ? `M-90-90H${view.W + 90}V${view.H + 90}H-90Z` : path(STRAIT)) + rest + island);
      set(coast, { d: (open ? '' : path(STRAIT)) + rest + island });

      const undecided = fade(t, -0.4, -0.05, 1.4, 1.85);
      show(whole, undecided);
      for (const node of [before, after, shore]) set(node, { d: island });
      visit(c);
      show(camp, fade(t, 0.6, 0.95, 1.1, 1.45));
      show(who, fade(t, 0.6, 0.95, 1.1, 1.4) * (visits ? (visits === 1 ? 1 - clamp(p / 0.3) : 0) : 1));
      show(peace, fade(t, 1.6, 1.95, 2.1, 2.5));
      show(spotted, fade(t, -0.35, 0, 0.08, 0.35));

      // The names slide from the two coasts to the two sides of the island.
      const f = view.focus;
      const s = clamp(here);
      const slide = (node: Element, far: Pt, near: Pt) => {
        const from = at(cameras[0])(far);
        set(node, { x: lerp(from[0], near[0], s), y: lerp(from[1], near[1], s) });
      };
      slide(canada, view.wide ? [-33, -13] : [-19, -17], [f.x + f.w * (view.wide ? 0.1 : 0.14), f.y + f.h * (view.wide ? 0.1 : 0.13)]);
      slide(greenland, view.wide ? [27, 17] : [16.5, 22.5], [f.x + f.w * (view.wide ? 0.88 : 0.83), f.y + f.h * (view.wide ? 0.94 : 0.98)]);
      show(names, presence(t, STEPS));
    },
  };
};
