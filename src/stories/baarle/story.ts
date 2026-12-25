import './style.css';
import { onFrame, siteTime } from '../../clock.ts';
import { clamp, dist, joinParts, lerp, mix, POINTS, resample, smooth, toPath, type Pt } from '../../geo.ts';
import { makeGrip } from '../../grip.ts';
import { boxAround, fitMap } from '../../map.ts';
import { makeShatter } from '../../shatter.ts';
import { byId, calm, el, fade, set, show, tween, type View } from '../../svg.ts';
import type { CreateStory, Frame } from '../story.ts';
import { DOOR, sideOf, WALL, windowsBeside, type Side } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as { border: Pt[]; belgium: Pt[][]; netherlands: { in: number; ring: Pt[] }[] };
const RINGS = [...D.belgium, ...D.netherlands.map((n) => n.ring)];
/** The map runs in from the left edge, along the real border, and out on the right. */
const SHARES = [30, 1140, 30];
/** The drawn house is about nine metres wide. */
const HOUSE_METRES = 9;
const REACH = 80;

const GABLE = `M${-WALL} 0V-395H-184V-440H-140V-485H-96V-530H-50V-574H50V-530H96V-485H140V-440H184V-395H${WALL}V0Z`;
/** Left end, right end and height of every step of the gable. */
const COPING = [[-WALL, -184, -395], [-184, -140, -440], [-140, -96, -485], [-96, -50, -530], [-50, 50, -574], [50, 96, -530], [96, 140, -485], [140, 184, -440], [184, WALL, -395]];
const RESULTS: Record<Side, string> = {
  nl: 'The door opens in the Netherlands, so the house counts as Dutch.',
  be: 'The door opens in Belgium, so the house counts as Belgian.',
  both: 'The border runs through the door. The house is in both countries and gets two numbers.',
};

export const create: CreateStory = ({ under, over, defs, redraw }) => {
  // The map: the shared line is the border itself, and these are the thirty loops it sheds.
  const map = el('g', {}, over);
  const loops = RINGS.map((_, i) => el('path', { class: `baarle-loop ${i < D.belgium.length ? 'fill-b' : 'fill-a'}` }, map));
  const labels = el('g', {}, over);
  const text = (cls: string, say: string, parent: Element = labels) => el('text', { class: cls }, parent, say);
  const names = [0, 1, 2, 3].map(() => [text('country', 'Netherlands'), text('country', 'Belgium')]);
  const village = el('g', {}, over);
  const hamlet = el('g', { class: 'baarle-draw' }, village);
  el('path', { class: 'baarle-paper', d: 'M-30 0V-16L-21-25L-12-16V0ZM12 0V-14L21-23L30-14V0ZM-12 0V-26H-9V-31H-5V-36H5V-31H9V-26H12V0Z' }, hamlet);
  el('path', { class: 'baarle-ink', d: 'M-3 0V-11H3V0Z' }, hamlet);
  const villageName = text('place', 'Baarle', village);

  // The house stands behind the line, so the border runs up its wall. The door is in front.
  const flood = el('rect', { y: -600, width: 900, height: 620 }, el('clipPath', { id: 'baarle-flood' }, defs));
  const back = el('g', { class: 'baarle-draw' }, under);
  const street = el('path', {}, back);
  const house = el('g', {}, back);
  el('path', { class: 'fill-a', d: GABLE }, house);
  el('path', { class: 'fill-b', d: GABLE, 'clip-path': 'url(#baarle-flood)' }, house);
  const bricks = [[-196, -205], [150, -372], [-130, -428], [46, -500], [188, -196], [-60, -380]];
  el('path', { class: 'baarle-fine', d: bricks.map(([x, y]) => `M${x} ${y}h20M${x + 10} ${y + 8}h20M${x + 10} ${y}v8`).join('') }, house);
  for (const [a, b, y] of COPING) el('rect', { class: 'baarle-paper', x: a - 5, y: y - 9, width: b - a + 10, height: 9 }, house);
  const pane = (x: number, top: number, w: number, h: number) => {
    el('path', { class: 'baarle-paper', d: `M${x - w / 2} ${top + h}V${top}Q${x} ${top - 14} ${x + w / 2} ${top}V${top + h}Z` }, house);
    el('path', { class: 'baarle-fine', d: `M${x} ${top - 6}V${top + h}M${x - w / 2} ${top + h * 0.36}H${x + w / 2}` }, house);
    el('rect', { class: 'baarle-paper', x: x - w / 2 - 6, y: top + h, width: w + 12, height: 7 }, house);
  };
  for (const x of [-160, -62, 62, 160]) pane(x, -350, 58, 108);
  for (const x of [-62, 62]) pane(x, -466, 42, 62);
  el('circle', { class: 'baarle-paper', cy: -524, r: 17 }, house);
  el('path', { class: 'baarle-paper', d: `M${-WALL - 5}-226H${WALL + 5}V-216H${-WALL - 5}Z` }, house);
  const shopWindows = [0, 1].map(() => {
    const g = el('g', {}, house);
    return { g, glass: el('rect', { class: 'baarle-paper', y: -158, height: 108 }, g), bars: el('path', { class: 'baarle-fine' }, g), sill: el('rect', { class: 'baarle-paper', y: -50, height: 8 }, g) };
  });
  // A bicycle on the Dutch side, a little tree on the Belgian side.
  const bike = el('g', { transform: `translate(${-WALL - 118} 0)` }, house);
  el('path', { d: 'M27-27m-25 0a25 25 0 1 0 50 0a25 25 0 1 0-50 0M85-27m-25 0a25 25 0 1 0 50 0a25 25 0 1 0-50 0' }, bike);
  el('path', { d: 'M27-27L48-64M27-27H54L46-70M54-27Q58-52 77-58M85-27L75-72Q72-80 60-78M36-71H54' }, bike);
  const tree = el('g', { transform: `translate(${WALL + 52} 0)` }, house);
  el('path', { d: 'M0-34V-78' }, tree);
  el('circle', { class: 'baarle-ink', cy: -100, r: 27 }, tree);
  el('path', { class: 'baarle-paper', d: 'M-19-34H19L14 0H-14Z' }, tree);

  const front = el('g', {}, over);
  const crosses = el('path', { class: 'baarle-cross' }, front);
  const sides = [text('small', 'NL', front), text('small', 'B', front)];
  const scaled = el('g', { class: 'baarle-draw' }, front);
  const grip = makeGrip(scaled, 'Front door. Use the left and right arrow keys to move it.', (to) => {
    const limit = WALL - 18 - DOOR - plateRoom;
    door = clamp((to[0] - middle) / size, -limit, limit);
    pushing++;
    update();
  });
  grip.node.classList.add('baarle-door');
  const doorway = el('g', {}, grip.node);
  el('rect', { class: 'baarle-paper', x: -DOOR, y: -150, width: DOOR * 2, height: 142 }, doorway);
  const threshold = el('path', { class: 'baarle-border' }, doorway);
  const cat = el('g', {}, doorway);
  el('path', { d: 'M14-12C38-8 32-28 25-34' , class: 'baarle-border' }, cat);
  el('path', { class: 'baarle-ink', d: 'M-21-8C-27-32-14-42-12-48C-20-54-20-66-17-81L-7-71H7L17-81C20-66 20-54 12-48C14-42 27-32 21-8Z' }, cat);
  el('path', { class: 'baarle-chalk', d: 'M-7-61v3M7-61v3M-3-53h6' }, cat);
  const leaves = [-1, 1].map((k) => {
    const g = el('g', {}, doorway);
    el('rect', { class: 'baarle-ink', x: k < 0 ? 0 : -DOOR, y: -150, width: DOOR, height: 142 }, g);
    el('path', { class: 'baarle-chalk', d: `M${k * -10}-138H${k * -31}V-104H${k * -10}ZM${k * -10}-46H${k * -31}V-20H${k * -10}ZM${k * -24}-84L${k * -15}-75L${k * -24}-66` }, g);
    return g;
  });
  el('path', { class: 'baarle-paper', d: `M${-DOOR}-150V-172Q0-194 ${DOOR}-172V-150Z` }, doorway);
  el('path', { d: 'M0-183V-150M-20-179V-150M20-179V-150', class: 'baarle-fine' }, doorway);
  el('rect', { class: 'baarle-paper', x: -DOOR - 9, y: -8, width: DOOR * 2 + 18, height: 8 }, doorway);
  el('rect', { class: 'baarle-focus', x: -DOOR - 12, y: -200, width: DOOR * 2 + 24, height: 210, rx: 6 }, doorway);
  const plates = ['19', '2'].map((n) => {
    const g = el('g', {}, doorway);
    el('rect', { class: 'baarle-paper', x: -17, y: -13, width: 34, height: 26, rx: 3 }, g);
    el('text', { y: 6.5, 'font-size': 19 }, g, n);
    return g;
  });

  const result = byId('baarle-result');
  let door = -80;
  let pushing = 0;
  let [middle, ground, size, plateSize, plateRoom] = [0, 0, 1, 1, 46];
  /** What is moving by itself: where the two colours meet on the wall, the two number plates, and the open door. */
  const goals = (side: Side) => [{ nl: WALL + 10, both: 0, be: -WALL - 10 }[side], +(side !== 'be'), +(side !== 'nl'), +(side === 'both')];
  let now = goals(sideOf(door));
  let moving = 0;
  let onScreen = false;

  function animate(before: number) {
    moving = onFrame((time) => {
      moving = 0;
      const goal = goals(sideOf(door));
      const pull = calm.matches || !onScreen ? 1 : 1 - Math.exp(-Math.min(50, time - before) / 90);
      now = now.map((v, i) => (Math.abs(goal[i] - v) < (i ? 0.004 : 0.4) ? goal[i] : lerp(v, goal[i], pull)));
      if (now.some((v, i) => v !== goal[i])) animate(time);
      redraw();
    });
  }
  function update() {
    const say = RESULTS[sideOf(door)];
    if (result.textContent !== say) result.textContent = say;
    if (!moving) animate(siteTime());
    redraw();
  }
  // Play moves the door one place along: onto the border first, then into Belgium. The hand needs a moment to get there.
  byId('baarle-door').addEventListener('auto', () => {
    const mine = ++pushing;
    const [from, to] = [door, { nl: 0, both: 80, be: -80 }[sideOf(door)]];
    tween(0, 1, 1700, (t) => {
      grip.node.classList.toggle('held', mine === pushing && t < 1);
      if (mine !== pushing) return;
      door = lerp(from, to, smooth(clamp((t - 0.35) / 0.6)));
      update();
    }, true);
  });
  // Let go of the door on the border, and it settles exactly on the line. The arrow keys don't, or they'd get stuck there.
  grip.node.addEventListener('pointerup', () => {
    if (sideOf(door) !== 'both') return;
    const settle = () => {
      door = calm.matches || Math.abs(door) < 0.5 ? 0 : door * 0.8;
      update();
      if (door) onFrame(settle);
    };
    settle();
  });

  function drawHouse(rise: number) {
    set(house, { transform: `translate(${middle} ${ground}) scale(${size} ${size * rise})` });
    set(scaled, { transform: `translate(${middle} ${ground}) scale(${size} ${size * rise})` });
    // The grip counts in screen pixels, but the door is drawn in the house's own units.
    grip.place([middle + door * size, ground]);
    set(grip.node, { transform: `translate(${door} 0)` });
    set(flood, { x: now[0] });
    windowsBeside(door, plateRoom).forEach(({ x, width }, i) => {
      const w = shopWindows[i];
      show(w.g, clamp((width - 26) / 8));
      set(w.glass, { x: x - width / 2, width });
      set(w.bars, { d: `M${x - width / 6}-158V-50M${x + width / 6}-158V-50M${x - width / 2}-122H${x + width / 2}` });
      set(w.sill, { x: x - width / 2 - 5, width: width + 10 });
    });
    plates.forEach((p, i) => {
      set(p, { transform: `translate(${(i ? 1 : -1) * (DOOR + plateRoom / 2 - 1)} -112) scale(${Math.max(0.001, now[i + 1] * plateSize)})` });
      show(p, now[i + 1]);
    });
    leaves.forEach((leaf, i) => set(leaf, { transform: `translate(${i ? DOOR : -DOOR} 0) scale(${1 - now[3] * 0.8} 1)` }));
    set(threshold, { d: Math.abs(door) < DOOR - 2 ? `M${-door}-150V-8` : '' });
    show(cat, clamp(now[3] * 2 - 0.6));
  }

  let frames: Frame[] = [];
  let metres = [1, 1, 1, 1];
  /** The pieces at home on the two maps they appear on: the whole area, and close up. */
  let flocks: { shatter: ReturnType<typeof makeShatter>; homes: Pt[][]; stem: (line: Pt[]) => Pt[] }[] = [];
  let loopWidth = 2.5;
  let baarle: Pt = [0, 0];

  return {
    place: { lon: 4.93, lat: 51.4425 },
    // Between the two maps every point moves in a straight line, so pixels per metre change evenly.
    scale: (t) => (t <= 1 ? 1 / lerp(1 / metres[0], 1 / metres[1], clamp(t)) : Math.exp(t <= 2 ? lerp(Math.log(metres[1]), Math.log(metres[2]), t - 1) : lerp(Math.log(metres[2]), Math.log(metres[3]), clamp(t - 2)))),
    frames: () => frames,
    // In from the left, once round the biggest Belgian piece, and out on the right.
    sign: () => {
      const full = D.belgium[0].slice(0, -1).map(([x, y]): Pt => [x * 0.6235, -y]);
      // Drawn this small, only the bigger corners count.
      const ring = full.reduce<Pt[]>((kept, p) => (kept.length && dist(kept[kept.length - 1], p) < 0.0011 ? kept : [...kept, p]), []);
      const low = ring.reduce((best, p, i) => (p[1] > ring[best][1] ? i : best), 0);
      const round = [...ring.slice(low), ...ring.slice(0, low + 1)];
      // Clockwise on screen: up the left side first.
      const area = ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0);
      if (area < 0) round.reverse();
      const [x, y] = round[0];
      return [[x - 0.02, y], ...round, [x + 0.013, y]];
    },

    layout(v: View) {
      const f = v.focus;
      const maps = [
        fitMap(v.wide ? { west: 4.85, east: 5.0, south: 51.385, north: 51.468 } : { west: 4.872, east: 4.988, south: 51.391, north: 51.459 }, f),
        fitMap(v.wide ? boxAround(D.belgium.flat(), 0.01) : { west: 4.872, east: 4.952, south: 51.4045, north: 51.4565 }, f),
        fitMap({ west: 4.9125, east: 4.9515, south: 51.4295, north: 51.4562 }, f),
      ];
      const drawn = maps.map((m): Frame => {
        const real = D.border.map(m.at);
        const [first, last] = [real[0], real[real.length - 1]];
        const line = joinParts([[[Math.min(-REACH, first[0]), first[1]], first], real, [last, [Math.max(v.W + REACH, last[0]), last[1]]]], SHARES);
        return { line, solid: [SHARES[0], POINTS - SHARES[2]] };
      });

      [middle, ground] = [f.x + f.w / 2, f.y + f.h * (v.wide ? 0.92 : 0.91)];
      size = Math.min((f.h * (v.wide ? 0.88 : 0.84)) / 583, (f.w * 0.92) / 700);
      plateSize = Math.max(1, 0.72 / size);
      plateRoom = 34 * plateSize + 18;
      const upright = joinParts([[[middle, v.H + REACH], [middle, v.H]], [[middle, v.H], [middle, 0]], [[middle, 0], [middle, -REACH]]], SHARES);
      frames = [drawn[0], drawn[1], { line: upright }, drawn[2]];
      metres = [maps[0].metresPerPixel, maps[1].metresPerPixel, HOUSE_METRES / (WALL * 2 * size), maps[2].metresPerPixel];

      flocks = [1, 2].map((m) => {
        // The loops grow out of the stretch of border right below them, not out of the part behind the text.
        const seen = drawn[m].line.map((p, i) => (p[0] > f.x - 40 && p[0] < v.W && p[1] > 0 ? i : -1)).filter((i) => i >= 0);
        const stem = (line: Pt[]) => resample(line.slice(seen[0], seen[seen.length - 1] + 1), POINTS);
        const shatter = makeShatter(RINGS.map((r) => r.map(maps[m].at)));
        return { shatter, stem, homes: shatter(stem(drawn[m].line), 1) };
      });
      loopWidth = v.wide ? 2.5 : 1.6;

      const put = (node: SVGTextElement, [x, y]: Pt) => set(node, { x, y });
      put(names[0][0], maps[0].at(v.wide ? [4.895, 51.457] : [4.9, 51.427]));
      put(names[0][1], maps[0].at(v.wide ? [4.975, 51.402] : [4.966, 51.4]));
      put(names[1][0], maps[1].at(v.wide ? [4.878, 51.442] : [4.892, 51.443]));
      put(names[1][1], maps[1].at(v.wide ? [4.889, 51.4025] : [4.8865, 51.4046]));
      put(names[3][0], maps[2].at(v.wide ? [4.9145, 51.4525] : [4.9192, 51.4525]));
      put(names[3][1], maps[2].at([4.9247, 51.4347]));
      put(names[2][0], [middle - 250 * size, ground - 520 * size]);
      put(names[2][1], [middle + 250 * size, ground - 520 * size]);
      baarle = maps[0].at([4.93, 51.4425]);
      set(hamlet, { transform: `translate(${baarle}) scale(${v.wide ? 1.3 : 0.9})` });
      put(villageName, [baarle[0], baarle[1] + (v.wide ? 24 : 18)]);

      set(street, { d: `M-90 ${ground}H${v.W + 90}` });
      const gap = v.wide ? 38 : 30;
      const arm = v.wide ? 10 : 7;
      const marks = Array.from({ length: Math.ceil((v.H - ground) / gap) }, (_, i) => ground + gap * (i + 0.62));
      set(crosses, { d: marks.map((y) => `M${middle - arm} ${y}h${arm * 2}M${middle} ${y - arm}v${arm * 2}`).join('') });
      sides.forEach((node, i) => put(node, [middle + (i ? 1 : -1) * (v.wide ? 34 : 24), marks[0] + 5]));
      update();
    },

    draw(t, line) {
      onScreen = t > 1.4 && t < 2.6;
      // Out of the line, back in while it stands up as a wall, out again, and home for good.
      const out = Math.max(fade(t, 0.05, 1, 1, 1.55), fade(t, 2.45, 3, 3, 3.75));
      show(map, out > 0 ? 1 : 0);
      if (out > 0) {
        const { shatter, stem, homes } = flocks[t < 2 ? 0 : 1];
        const from = out < 1 ? shatter(stem(line), 0) : homes;
        const ranks = loops.length - 1;
        loops.forEach((loop, i) => {
          // Not all at once: the big ones leave first.
          const k = smooth(clamp(out * 1.5 - (0.5 * i) / ranks));
          set(loop, { d: toPath(mix(from[i], homes[i], k), k > 0.5) });
          loop.style.strokeWidth = String(lerp(loopWidth * 1.8, loopWidth, k));
        });
      }
      show(village, fade(t, -0.3, -0.05, 0.05, 0.35));
      names[0].forEach((n) => show(n, fade(t, -0.3, -0.05, 0.05, 0.35)));
      names[1].forEach((n) => show(n, fade(t, 0.75, 0.98, 1.02, 1.25)));
      names[2].forEach((n) => show(n, middle > 400 ? fade(t, 1.75, 1.98, 2.02, 2.25) : 0));
      names[3].forEach((n) => show(n, fade(t, 2.75, 2.98, 3.02, 3.25)));

      const rise = smooth(fade(t, 1.55, 1.95, 2.05, 2.45));
      for (const node of [back, front]) show(node, clamp(rise * 5));
      if (rise > 0) drawHouse(Math.max(0.001, rise));
    },
  };
};
