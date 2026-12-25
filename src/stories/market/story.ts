import { clamp, inRing, joinParts, lerp, nearestOnRing, POINTS, resample, smooth, toPath, type Pt } from '../../geo.ts';
import { makeGrip } from '../../grip.ts';
import { byId, el, fade, set, show, tween, water, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { buildMarket, HANDLES, OFFICIAL_ORDER, type MarketData } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as MarketData;
/** Shares of the line: in from the south, up the two halves of the rock, out to the north. */
const SHARES = [20, 25, 25, 20];
const BOLTS = new Set(['1', '11', '12']);
/** One fair answer to the puzzle, in metres, for when Play solves it: 7 m² off an equal swap. */
const ANSWER: Pt[] = [[-64, 22], [-64, -4], [-6, -4], [55, -16], [55, -52]];

export const create: CreateStory = ({ under, over, redraw }) => {
  const rules = buildMarket(D);
  let handles = rules.startHandles();
  let moved = false;
  let solving = 0;
  let m2p = (_: Pt): Pt => [0, 0];
  let p2m = (_: Pt): Pt => [0, 0];
  let metresPerPixel = 1;
  let straight: Pt[] = [];
  let official: Pt[] = [];
  let user: Pt[] = [];

  // The line colours both sides. The water covers everything but the rock, so the rock stands out.
  const scene = el('g', {}, under);
  const sea = water(scene, 'shallows');
  const outline = el('path', { class: 'coast' }, scene);
  const sweden = el('text', { class: 'country' }, scene, 'Sweden');
  const finland = el('text', { class: 'country' }, scene, 'Finland');

  const station = el('g', {}, over);
  const sheds = D.buildings.map(() => el('path', { class: 'shed' }, station));
  const tower = el('path', { class: 'tower' }, station);
  const gap = el('g', {}, over);
  const gapLine = el('path', { class: 'measure' }, gap);
  const gapText = el('text', { class: 'small' }, gap, '45 m');
  const lamp = el('circle', { class: 'lamp', r: 5 }, station);
  const oldLine = el('path', { class: 'old-line' }, over);
  const pins = el('g', {}, over);
  const pinDots = OFFICIAL_ORDER.map((k) => el('circle', { class: BOLTS.has(k) ? 'bolt' : 'hole-dot', r: BOLTS.has(k) ? 6 : 5 }, pins));

  const grips = el('g', {}, over);
  const gripNodes = Array.from({ length: HANDLES }, (_, i) =>
    makeGrip(grips, `Border point ${i + 1} of ${HANDLES}. Use the arrow keys to move it.`, (to) => {
      const p = p2m(to);
      // Points stay on the rock. Off the edge, they slide along the shore.
      handles[i] = inRing(p[0], p[1], D.islet) ? p : nearestOnRing(p, D.islet);
      moved = true;
      solving++;
      update();
    }),
  );

  const [ruleLight, ruleLand, ruleTangle, needle, result] = ['rule-light', 'rule-land', 'rule-tangle', 'needle', 'fix-result'].map((id) => byId(id));
  const write = (node: HTMLElement, text: string) => node.textContent !== text && (node.textContent = text);

  function update() {
    user = resample(rules.userLine(handles).map(m2p), POINTS).reverse();
    const v = rules.judge(rules.userLine(handles));
    write(ruleLight, v.lighthouse === 'Finland' ? 'The lighthouse is in Finland' : v.lighthouse === 'both' ? 'The border runs through the lighthouse' : 'The lighthouse is in Sweden');
    ruleLight.classList.toggle('ok', v.lighthouse === 'Finland');
    const short = `${Math.abs(v.delta).toLocaleString('en')} m² short`;
    write(ruleLand, v.fair ? 'Nobody has lost any land' : v.delta > 0 ? `Sweden is ${short}` : `Finland is ${short}`);
    ruleLand.classList.toggle('ok', v.fair);
    ruleTangle.hidden = !v.tangled;
    write(ruleTangle, 'The border crosses itself');
    needle.style.left = `${50 + 50 * Math.max(-1, Math.min(1, v.delta / 6000))}%`;
    write(result, v.solved ? 'Solved. Both countries would sign that.' : '');
    redraw();
  }
  byId('fix-reset').addEventListener('click', () => {
    handles = rules.startHandles();
    moved = false;
    solving++;
    update();
  });
  // One point after the other, the way you'd drag them. The hand needs a moment to get to each.
  byId('market-fix').addEventListener('auto', () => {
    const mine = ++solving;
    const start = rules.startHandles();
    moved = true;
    tween(0, HANDLES, 1200 * HANDLES, (t) => {
      gripNodes.forEach((grip, i) => grip.node.classList.toggle('held', mine === solving && i === Math.floor(t)));
      if (mine !== solving) return;
      handles = start.map((p, i) => {
        const k = smooth(clamp((t - i - 0.4) / 0.55));
        return [lerp(p[0], ANSWER[i][0], k), lerp(p[1], ANSWER[i][1], k)];
      });
      update();
    }, true);
  });

  return {
    place: { lon: 19.1319, lat: 60.3008 },
    scale: () => metresPerPixel,
    frames: () => [straight, straight, moved ? user : straight, official].map((line) => ({ line })),
    // Turned a quarter, so north to south becomes left to right.
    sign: () => OFFICIAL_ORDER.map((k) => [-D.points[k][1], -D.points[k][0]]),

    layout(v: View) {
      const f = v.focus;
      // Small screens zoom in on the middle of the rock, where the border is.
      const box = v.wide ? { w: -165, e: 195, s: -132, n: 104 } : { w: -112, e: 112, s: -128, n: 100 };
      const s = Math.min(f.w / (box.e - box.w), f.h / (box.n - box.s));
      metresPerPixel = 1 / s;
      const [cx, cy, mx, my] = [f.x + f.w / 2, f.y + f.h / 2, (box.e + box.w) / 2, (box.n + box.s) / 2];
      m2p = ([x, y]) => [cx + (x - mx) * s, cy - (y - my) * s];
      p2m = ([x, y]) => [(x - cx) / s + mx, my - (y - cy) / s];

      const P = Object.fromEntries(Object.entries(D.points).map(([k, p]) => [k, m2p(p)])) as Record<string, Pt>;
      const [n, , , , e] = rules.oldLine.map(m2p);
      straight = joinParts([[n, P['2']], [P['2'], P['1']], [P['1'], P['9']], [P['9'], e]], SHARES).reverse();
      official = joinParts(
        [[n, P['11'], P['2']], ['2', '3', '4', '5', '1'].map((k) => P[k]), ['1', '6', '7', '8', '9'].map((k) => P[k]), [P['9'], P['12'], e]],
        SHARES,
      ).reverse();

      // One tiny rock far to the west is left out: it would only peek out from behind the text.
      const rock = [D.islet, ...D.skerries.filter((r) => r[0][0] > -190)].map((r) => toPath(r.map(m2p), true)).join('');
      set(outline, { d: rock });
      sea(`M-90-90H${v.W + 90}V${v.H + 90}H-90Z${rock}`);
      D.buildings.forEach((b, i) => set(sheds[i], { d: toPath(b.map(m2p), true) }));
      set(tower, { d: toPath(D.lighthouse.map(m2p), true) });
      const light = m2p([-43.3, 7.6]);
      set(lamp, { cx: light[0], cy: light[1] });

      const label = (node: SVGTextElement, p: Pt, dx = 0, dy = 0) => set(node, { x: m2p(p)[0] + dx, y: m2p(p)[1] + dy });
      label(sweden, v.wide ? [-105, -108] : [-74, -112]);
      label(finland, v.wide ? [118, 74] : [76, 78]);
      const to = m2p([1.2, 7.6]);
      set(gapLine, { d: `M${light}L${to}` });
      set(gapText, { x: lerp(light[0], to[0], 0.6), y: to[1] - 9 });
      set(oldLine, { d: toPath(rules.oldLine.map(m2p)) });
      OFFICIAL_ORDER.forEach((k, i) => set(pinDots[i], { cx: P[k][0], cy: P[k][1] }));
      update();
    },

    draw(t: number) {
      show(scene, presence(t, 4));
      show(station, fade(t, 0.5, 0.9, 3.1, 3.5));
      show(gap, fade(t, 0.8, 1, 1.1, 1.4));
      show(oldLine, fade(t, 1.5, 1.9, 3.05, 3.4));
      show(pins, fade(t, 2.85, 3, 3.05, 3.3));
      const canPlay = fade(t, 1.6, 1.95, 2.1, 2.4);
      show(grips, canPlay);
      handles.forEach((h, i) => gripNodes[i].place(m2p(h)));
    },
  };
};
