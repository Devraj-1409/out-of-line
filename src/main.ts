import '@fontsource-variable/bricolage-grotesque/standard.css';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import './style.css';
import { setupBookmarks } from './bookmarks.ts';
import { setupFilm } from './film.ts';
import { createFinale } from './finale.ts';
import { beyond, clamp, joinParts, leftSide, lerp, mix, POINTS, smooth, toPath, type Pt } from './geo.ts';
import { setupMenu } from './menu.ts';
import { setupNext } from './next.ts';
import { setupReceipts } from './receipts.ts';
import { creators } from './stories/index.ts';
import type { Frame } from './stories/story.ts';
import { byId, calm, el, fade, show, type View } from './svg.ts';
import { wind } from './winding.ts';

const svg = document.querySelector<SVGSVGElement>('#map')!;
const defs = el('defs', {}, svg);
el('path', { class: 'wave', d: 'M0 8q8-5 16 0t16 0' }, el('pattern', { id: 'waves', width: 32, height: 16, patternUnits: 'userSpaceOnUse' }, defs));
// The line always splits the screen into two colours: one on its left, the other on its right.
const sides = el('g', {}, svg);
el('rect', { class: 'fill-b', width: '100%', height: '100%' }, sides);
const left = el('path', { class: 'fill-a', 'fill-rule': 'evenodd' }, sides);
const under = el('g', {}, svg);
const thin = el('path', { class: 'line thin' }, svg);
const bold = el('path', { class: 'line' }, svg);
const over = el('g', {}, svg);

/** The borders the title's line bends into. */
const OPENING = ['bir-tawil', 'jungholz', 'gambia'];

let queued = 0;
const redraw = () => (queued ||= requestAnimationFrame(draw));

type Ink = [red: number, green: number, blue: number];
const INKS: [Ink, Ink] = [[255, 201, 61], [98, 188, 232]];
const readInk = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Ink;
const blend = (a: Ink[], b: Ink[], t: number) => a.map((ink, i) => ink.map((v, k) => lerp(v, b[i][k], t))) as [Ink, Ink];
function paint(node: HTMLElement | SVGElement, inks: Ink[]) {
  inks.forEach((ink, i) => node.style.setProperty(i ? '--b' : '--a', `rgb(${ink.map(Math.round)})`));
}

// The page is a row of steps: the title, every step of every story, and the end.
const steps = [...document.querySelectorAll<HTMLElement>('.step')];
const last = steps.length - 1;
const cards = steps.slice(1).map((step) => step.querySelector<HTMLElement>('.card')!);
const chapters = [...document.querySelectorAll<HTMLElement>('.story')].map((section) => {
  const own = section.querySelectorAll<HTMLElement>('.step');
  const layers = [el('g', {}, under), el('g', {}, over)] as const;
  // Every story is its own two-colour print.
  const inks = section.dataset.inks!.split(' ').map(readInk) as [Ink, Ink];
  for (const node of [section, ...layers]) paint(node, inks);
  const story = creators[section.id]({ under: layers[0], over: layers[1], defs, redraw });
  return { id: section.id, section, inks, first: steps.indexOf(own[0]), count: own.length, layers, story };
});
const chapterAt = (step: number) => chapters.find((c) => step >= c.first && step < c.first + c.count);
const finale = createFinale(over, chapters.map((c) => ({ id: c.id, name: c.section.querySelector('h2')!.textContent!, sign: c.story.sign })));

let view: View;
let opening: Pt[] = [];
let ending: Pt[] = [];
let drawn: Pt[] = [];
let drawnInks = INKS;
/** While someone jumps to another story, the line bends straight from where it was, and the scenery hides. */
let flight: { from: Pt[]; inks: [Ink, Ink]; start: number; hide: boolean } | null = null;

function layout() {
  const [W, H] = [svg.clientWidth, svg.clientHeight];
  // The observer also calls this once when it starts watching, before anything has changed.
  if (W === view?.W && H === view.H) return;
  const wide = W >= 900;
  const dock = parseFloat(getComputedStyle(chapters[0].section).scrollMarginTop);
  const left = wide ? Math.max(W * 0.4, 460) : 16;
  view = { W, H, wide, dock, focus: wide ? { x: left, y: H * 0.1, w: W - left - 60, h: H * 0.8 } : { x: 16, y: 16, w: W - 32, h: dock - 52 } };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const tall = cards.map((card) => card.offsetHeight);
  cards.forEach((card, i) => card.style.setProperty('--tall', `${tall[i]}px`));
  for (const c of chapters) c.story.layout(view);
  ending = finale.layout(view);
  // The title sits on the first story's line, which is dead straight. Where there's room, it then goes out of line.
  const straight = chapters[0].story.frames()[0].line;
  const y = straight[0][1];
  document.documentElement.style.setProperty('--line-y', `${y}px`);
  const signs = chapters.filter((c) => OPENING.includes(c.id)).map((c) => c.story.sign());
  const area = { x: W * 0.55, y: H * 0.1, w: W * 0.45 - 90, h: H * 0.8 };
  const bent = wind(signs, area, W, signs.length, y);
  opening = wide ? joinParts(bent.parts, bent.shares) : straight;
  redraw();
}

/** Which step we're at. Whole numbers are steps; in between, one is turning into the next. */
function phase() {
  return steps.slice(1).reduce((p, s) => p + smooth(clamp((view.H - s.getBoundingClientRect().top) / (view.H - view.dock))), 0);
}

function frameAt(step: number): Frame {
  if (step === 0) return { line: opening };
  const c = chapterAt(step);
  return c ? c.story.frames()[step - c.first] : { line: ending };
}

/** Between two places the line swims, like a rope being pulled through water. */
function swim(line: Pt[], t: number): Pt[] {
  if (t <= 0 || t >= 1 || calm.matches) return line;
  const swing = Math.min(view.W, view.H) * 0.16 * Math.sin(Math.PI * t);
  return line.map(([x, y], k) => {
    const s = k / line.length;
    return [x + swing * Math.sin(Math.PI * 2 * (1.5 * s + t)), y + swing * 0.7 * Math.cos(Math.PI * 2 * (1.2 * s - t * 0.5))];
  });
}

/** On a short phone a tall card reaches down over the corner with the scale. */
const corner = document.querySelector<HTMLElement>('.instrument')!;
function crowded(i: number) {
  const { top, bottom } = corner.getBoundingClientRect();
  return steps.slice(i, i + 2).some((step) => {
    const card = step.querySelector('.card')?.getBoundingClientRect();
    return card && card.top - 20 < bottom && card.bottom + 20 > top;
  });
}

const inksAt = (step: number) => chapterAt(step)?.inks ?? INKS;

function draw(now: number) {
  queued = 0;
  const p = phase();
  const i = Math.min(Math.floor(p), last - 1);
  const t = p - i;
  const room = view.wide || !crowded(i);
  const [a, b] = [frameAt(i), frameAt(i + 1)];
  let line = mix(a.line, b.line, t);
  if (i > 0 && i + 1 < last && chapterAt(i) !== chapterAt(i + 1)) line = swim(line, t);

  let inks = blend(inksAt(i), inksAt(i + 1), t);
  let veil = 1;
  if (flight) {
    const k = clamp((now - flight.start) / 1100);
    line = mix(flight.from, line, smooth(k));
    inks = blend(flight.inks, inks, smooth(k));
    if (flight.hide) {
      line = swim(line, k);
      veil = clamp((k - 0.6) / 0.4);
    }
    if (k >= 1) flight = null;
    else redraw();
  }
  paint(sides, inks);
  drawnInks = inks;
  for (const layer of [under, over]) layer.style.opacity = String(veil);
  byId('steps').style.opacity = String(veil);
  drawn = line;

  let visible = 1;
  for (const c of chapters) {
    const step = p - c.first;
    const on = step > -1 && step < c.count;
    for (const layer of c.layers) layer.style.display = on ? '' : 'none';
    if (on) visible = Math.min(visible, c.story.draw(step, line) ?? 1);
  }
  finale.show(fade(p, last - 0.2, last));

  const [from, to] = [0, 1].map((k) => Math.round(lerp(a.solid?.[k] ?? k * POINTS, b.solid?.[k] ?? k * POINTS, t)));
  // Both ends carry on past the edge of the screen, so the line never comes loose while it travels.
  const middle: Pt = [view.W / 2, view.H / 2];
  const [head, tail] = [beyond(line[0], middle), beyond(line[POINTS - 1], middle)];
  left.setAttribute('d', toPath(leftSide(line, middle), true));
  bold.setAttribute('d', toPath([...(from ? [] : [head]), ...line.slice(from, to), ...(to < POINTS ? [] : [tail])]));
  thin.setAttribute('d', (from ? toPath([head, ...line.slice(0, from + 1)]) : '') + (to < POINTS ? toPath([...line.slice(to - 1), tail]) : ''));
  for (const path of [bold, thin]) show(path, lerp(1, visible, veil));

  instrument(p, i, t, room);
  // The title page is gone by the time the first card is in place.
  show(document.querySelector<HTMLElement>('.dek')!, fade(p, -2, -1, 0.4, 0.8));
  document.querySelector('h1')!.style.opacity = String(fade(p, -2, -1, 0.8, 1));
  bookmarks.update(p);
  film.update(p);
  signs.update(p);
}

/** The coordinates and scale bar in the corner. */
function instrument(p: number, i: number, t: number, room: boolean) {
  const [a, b] = [chapterAt(i) ?? chapterAt(i + 1)!, chapterAt(i + 1) ?? chapterAt(i)!];
  const [x, y] = [a.story.place, b.story.place];
  // The short way round, which can be across the date line.
  const turn = ((((y.lon - x.lon + 180) % 360) + 360) % 360) - 180;
  const lon = ((((x.lon + turn * t + 180) % 360) + 360) % 360) - 180;
  const angle = (v: number, plus: string, minus: string) =>
    `${Math.floor(Math.abs(v))}° ${String(Math.floor((Math.abs(v) % 1) * 60)).padStart(2, '0')}′ ${v < 0 ? minus : plus}`;
  byId('coords').textContent = `${angle(lerp(x.lat, y.lat, t), 'N', 'S')}  ${angle(lon, 'E', 'W')}`;

  const perPixel = a === b ? a.story.scale(p - a.first) : Math.exp(lerp(Math.log(a.story.scale(i - a.first)), Math.log(b.story.scale(0)), t));
  const reach = 120 * perPixel;
  const ten = 10 ** Math.floor(Math.log10(reach));
  const metres = (reach / ten >= 5 ? 5 : reach / ten >= 2 ? 2 : 1) * ten;
  const units: [number, string][] = [[1000, 'km'], [1, 'm'], [0.01, 'cm'], [0.001, 'mm']];
  const [size, unit] = units.find(([u]) => metres >= u * 0.999) ?? units[3];
  byId('scale-label').textContent = `${Number((metres / size).toPrecision(2))} ${unit}`;
  byId('scale-bar').style.width = `${metres / perPixel}px`;
  show(corner, room ? fade(p, 0.5, 0.95, last - 0.9, last - 0.5) : 0);
}

function fly(hide = true) {
  if (!calm.matches) flight = { from: drawn, inks: drawnInks, start: performance.now(), hide };
}

/** Notes down how far the reader has come, for the back button and for a reload. */
function remember() {
  clearTimeout(settled);
  history.replaceState({ y: scrollY }, '');
}
let settled = 0;

/** Takes the reader straight to a part of the page: the title, a story, the sources or the about section. */
function travel(place: HTMLElement) {
  remember();
  history.pushState(null, '', place === home ? location.pathname + location.search : `#${place.id}`);
  const onMap = home.contains(place);
  if (onMap) fly();
  const near = Math.abs(place.getBoundingClientRect().top) < 3 * innerHeight;
  place.scrollIntoView({ behavior: near && !onMap && !calm.matches ? 'smooth' : 'instant' });
  const title = place.querySelector<HTMLElement>('h1, h2')!;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  redraw();
}

const home = byId('home');
setupReceipts(chapters);
const bookmarks = setupBookmarks(chapters, (id) => travel(byId(id)));
setupMenu(travel);
const film = setupFilm(steps, { at: phase, rewind: () => travel(home) });
const signs = setupNext(steps, chapters, film.turn);
layout();
// The title's line starts out straight.
drawn = chapters[0].story.frames()[0].line;
fly(false);
new ResizeObserver(layout).observe(svg);
addEventListener('scroll', () => {
  redraw();
  clearTimeout(settled);
  settled = window.setTimeout(remember, 300);
}, { passive: true });
addEventListener('beforeunload', remember);
// Words can appear on a card while you play with it. Its room only ever grows, or the card would jump under your finger.
const growth = new ResizeObserver((changes) => {
  for (const card of changes.map((c) => c.target as HTMLElement)) {
    const tall = Math.max(card.offsetHeight, parseFloat(card.style.getPropertyValue('--tall')));
    card.style.setProperty('--tall', `${tall}px`);
  }
});
for (const card of cards) growth.observe(card);

/** What the address points at. A single fact is folded away in its story's list, so that has to open first. */
function linked() {
  const place = [...document.querySelectorAll<HTMLElement>('.story, #sources, #about, #receipt-list li')].find((n) => `#${n.id}` === location.hash);
  const list = place?.closest('details');
  if (list) list.open = true;
  return place;
}
/** Goes to where the reader was, or else to whatever the address points at. */
function land(otherwise?: HTMLElement) {
  const y: number | undefined = history.state?.y;
  const place = linked() ?? otherwise;
  if (y === undefined) place?.scrollIntoView({ behavior: 'instant' });
  else scrollTo({ top: y, behavior: 'instant' });
}
// The browser would do this too early, before the page has its final height.
history.scrollRestoration = 'manual';
land();
addEventListener('popstate', () => {
  fly();
  land(home);
});
