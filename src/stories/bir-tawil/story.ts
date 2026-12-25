import { clamp, joinParts, mix, POINTS, toPath, type Pt } from '../../geo.ts';
import { byId, el, fade, set, show, tween, water, type View } from '../../svg.ts';
import type { CreateStory } from '../story.ts';
import raw from './shape.json';

const D = raw as unknown as { trapezoid: Pt[]; line1902: Pt[]; coast: Pt[]; coast22: Pt };
const BOX = { west: 32.95, east: 37, south: 21.5, north: 23.35 };
const SQUASH = Math.cos((22.4 * Math.PI) / 180);
/** Shares of the line: west of Bir Tawil, along it, on to the coast, then out to sea. */
const SHARES = [20, 22, 38, 20];
const AT_COAST = POINTS * 0.8;

export const create: CreateStory = ({ under, over, defs, redraw }) => {
  const landClip = el('path', {}, el('clipPath', { id: 'bt-land' }, defs));
  const sheetClip = el('rect', {}, el('clipPath', { id: 'bt-sheet' }, defs));

  // The base map: the sea and the names. The line itself colours the two countries.
  const base = el('g', {}, under);
  const sea = water(base, 'sea');
  const shore = el('path', { class: 'coast' }, base);
  const label = (text: string, cls: string, parent: Element) => el('text', { class: cls }, parent, text);
  const egypt = label('Egypt', 'country', base);
  const sudan = label('Sudan', 'country', base);
  const redSea = label('Red Sea', 'water', base);
  const parallel = label('22nd parallel', 'small', base);
  const bendNames = el('g', {}, over);
  const halaib = label("Hala'ib", 'place', bendNames);
  const birTawil = label('Bir Tawil', 'place', bendNames);
  const birTawilPointer = el('path', { class: 'measure' }, bendNames);

  // Each country's own map, on see-through paper. The inks go in a layer of their own, where yellow over blue makes green.
  const sheets = el('g', {}, over);
  el('rect', { class: 'desk', width: '100%', height: '100%' }, sheets);
  const print = el('g', { class: 'overprint' }, sheets);
  const makeSheet = (title: string, cls: string) => {
    const ink = el('g', { class: 'sheet' }, print);
    const paper = el('rect', { class: 'sheet-paper' }, ink);
    const claim = el('path', { class: cls }, el('g', { 'clip-path': 'url(#bt-land)' }, el('g', { 'clip-path': 'url(#bt-sheet)' }, ink)));
    const g = el('g', {}, sheets);
    const border = el('path', { class: 'line sheet-line' }, el('g', { 'clip-path': 'url(#bt-land)' }, el('g', { 'clip-path': 'url(#bt-sheet)' }, g)));
    const coast = el('path', { class: 'coast', 'clip-path': 'url(#bt-sheet)' }, g);
    const frame = el('rect', { class: 'frame' }, g);
    const move = (transform: string) => [ink, g].forEach((n) => set(n, { transform }));
    return { move, paper, claim, border, coast, frame, name: el('text', { class: 'sheet-name' }, g, title) };
  };
  const sudanMap = makeSheet("Sudan's map", 'fill-b');
  const egyptMap = makeSheet("Egypt's map", 'fill-a');
  const marks = el('g', {}, over);
  const hole = el('path', { class: 'hole' }, marks);
  const both = [label("Hala'ib", 'place', marks), label('claimed by both', 'small', marks)];
  const none = [label('Bir Tawil', 'place', marks), label('unclaimed', 'small', marks)];
  const nonePointer = el('path', { class: 'measure' }, marks);

  let flat: Pt[] = [];
  let crooked: Pt[] = [];
  let at = (_: Pt): Pt => [0, 0];
  let centre: Pt = [0, 0];
  let travel = 0;
  let view: View;
  let metresPerPixel = 1;

  const state = { apart: 1, stacked: false, egypt: 0, sudan: 0, claim: '' };
  const slider = byId<HTMLInputElement>('stack');
  const result = byId('stack-result');

  function setApart(value: number, fromSlider = false) {
    state.apart = clamp(value);
    if (!fromSlider) slider.value = String(Math.round((1 - state.apart) * 100));
    if (state.apart < 0.02 && !state.stacked) {
      state.stacked = true;
      result.textContent = "Hala'ib turns green, because both countries claim it. One patch stays blank.";
      byId('stack-after').hidden = false;
    } else if (state.apart > 0.1 && state.stacked) {
      state.stacked = false;
      result.textContent = '';
      byId('stack-after').hidden = true;
    }
    redraw();
  }
  const settle = () => {
    if (state.apart > 0 && state.apart < 0.3) tween(state.apart, 0, 260, (v) => setApart(v));
  };
  slider.addEventListener('input', () => setApart(1 - Number(slider.value) / 100, true));
  slider.addEventListener('change', settle);

  // Dragging a map with a mouse or pen. On touch screens the slider does it, so the page can still scroll.
  for (const [sheet, direction] of [[egyptMap, 1], [sudanMap, -1]] as const) {
    let grab: { y: number; apart: number } | null = null;
    sheet.frame.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      grab = { y: e.clientY, apart: state.apart };
      sheet.frame.setPointerCapture(e.pointerId);
    });
    sheet.frame.addEventListener('pointermove', (e) => grab && setApart(grab.apart - (direction * (e.clientY - grab.y)) / travel));
    const drop = () => {
      if (grab) settle();
      grab = null;
    };
    sheet.frame.addEventListener('pointerup', drop);
    sheet.frame.addEventListener('pointercancel', drop);
  }

  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-claim]')];
  const outcomes: Record<string, string> = {
    '': '',
    egypt: "Egypt gains Bir Tawil. But only the 1902 line puts it in Egypt, and that line hands Hala'ib to Sudan.",
    sudan: "Sudan gains Bir Tawil. But only the 1899 line puts it in Sudan, and that line hands Hala'ib to Egypt.",
  };
  for (const button of buttons)
    button.addEventListener('click', () => {
      state.claim = state.claim === button.dataset.claim ? '' : button.dataset.claim!;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.claim === state.claim));
      byId('claim-result').textContent = outcomes[state.claim];
      for (const who of ['egypt', 'sudan'] as const) {
        const from = state[who];
        const to = state.claim === who ? 1 : 0;
        if (from !== to) tween(from, to, 700, (v) => ((state[who] = v), redraw()));
      }
    });

  return {
    place: { lon: 33.74, lat: 21.87 },
    scale: () => metresPerPixel,
    // The first line is the 22nd parallel. The opening title sits on it too.
    frames: () => [flat, crooked, crooked, crooked, crooked].map((line) => ({ line, solid: [0, AT_COAST] })),
    sign: () => D.line1902.map(([lon, lat]) => [lon * SQUASH, -lat]),

    layout(v: View) {
      view = v;
      const { focus: f, W } = v;
      const s = Math.min(f.w / ((BOX.east - BOX.west) * SQUASH), f.h / (BOX.north - BOX.south));
      metresPerPixel = 110_750 / s;
      centre = [f.x + f.w / 2, f.y + f.h / 2];
      const midLon = (BOX.east + BOX.west) / 2;
      const midLat = (BOX.north + BOX.south) / 2;
      at = (p) => [centre[0] + (p[0] - midLon) * SQUASH * s, centre[1] - (p[1] - midLat) * s];

      const [a, b, c, end] = [D.trapezoid[0], D.trapezoid[3], D.coast22, D.line1902[D.line1902.length - 1]].map(at);
      const out = (p: Pt): Pt => [W + 60, p[1]];
      flat = joinParts([[[-60, a[1]], a], [a, b], [b, c], [c, out(c)]], SHARES);
      crooked = joinParts([[[-60, a[1]], a], D.trapezoid.map(at), D.line1902.slice(3).map(at), [end, out(end)]], SHARES);

      const coast = D.coast.map(at);
      const upTo = (x: number) => toPath([[x, coast[0][1]], ...coast, [x, coast[coast.length - 1][1]]], true);
      set(landClip, { d: upTo(-90) });
      sea(upTo(W + 90));
      for (const node of [shore, egyptMap.coast, sudanMap.coast]) set(node, { d: toPath(coast) });

      const [x0, y0] = at([BOX.west, BOX.north]);
      const [x1, y1] = at([BOX.east, BOX.south]);
      const rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 6 };
      set(sheetClip, rect);
      const half = (rect.height * 0.86) / 2;
      // On a short phone the maps start out overlapping a little, so both fit on the screen.
      travel = Math.min(half + 12, centre[1] - half - 12);
      for (const map of [egyptMap, sudanMap]) for (const node of [map.paper, map.frame]) set(node, rect);
      set(egyptMap.name, { x: x0 + 14, y: y0 + 26 });
      set(sudanMap.name, { x: x0 + rect.width * 0.42, y: y1 - 14 });

      const put = (node: SVGTextElement, p: Pt, dx = 0, dy = 0) => {
        const [x, y] = at(p);
        set(node, { x: x + dx, y: y + dy });
      };
      put(egypt, [34.5, 22.75]);
      put(sudan, [35.35, 21.66]);
      put(redSea, [36.62, 22.95]);
      put(parallel, [33.05, 22], v.wide ? 0 : 36, -12);
      put(halaib, [35.75, 22.38]);
      put(both[0], [35.75, 22.42]);
      put(both[1], [35.75, 22.42], 0, 18);
      // On a phone the patch is too small to hold its own name, so the name hangs below it on a pointer.
      const patch: Pt = [33.63, 21.88];
      const [patchX, patchY] = at(patch);
      const below = y1 + 24 - patchY;
      const pointer = v.wide ? '' : toPath([[patchX, patchY], [patchX, y1 + 8]]);
      for (const node of [birTawilPointer, nonePointer]) set(node, { d: pointer });
      put(birTawil, patch, 0, v.wide ? 5 : below);
      put(none[0], patch, 0, v.wide ? -3 : below);
      put(none[1], patch, 0, v.wide ? 14 : below + 16);
      set(hole, { d: toPath(D.trapezoid.map(at), true) });
    },

    draw(t: number) {
      const { W, H } = view;
      show(base, fade(t, -0.7, -0.05, 1.05, 1.5));
      show(parallel, fade(t, -0.4, 0, 0.05, 0.4));
      show(bendNames, fade(t, 0.75, 1, 1.05, 1.3));

      const visible = fade(t, 1.5, 1.95, 4.05, 4.4);
      show(sheets, visible);
      if (visible) {
        // Scrolling on without playing stacks the maps anyway, so the next step makes sense.
        const apart = state.apart * (1 - clamp((t - 2) * 1.6));
        const size = 1 - 0.14 * apart;
        const back = `translate(${centre[0]} ${centre[1]}) scale(${size}) translate(${-centre[0]} ${-centre[1]})`;
        egyptMap.move(`translate(0 ${-travel * apart}) ${back}`);
        sudanMap.move(`translate(0 ${travel * apart}) ${back}`);
        const egyptLine = mix(flat, crooked, state.egypt).slice(0, AT_COAST);
        const sudanLine = mix(crooked, flat, state.sudan).slice(0, AT_COAST);
        const corner = (l: Pt[], y: number): Pt[] => [...l, [W + 60, l[l.length - 1][1]], [W + 60, y], [-60, y]];
        set(egyptMap.claim, { d: toPath(corner(egyptLine, -400), true) });
        set(sudanMap.claim, { d: toPath(corner(sudanLine, H + 400), true) });
        set(egyptMap.border, { d: toPath(egyptLine) });
        set(sudanMap.border, { d: toPath(sudanLine) });
        const playable = t > 1.6 && t < 2.4;
        for (const sheet of [egyptMap, sudanMap]) sheet.frame.classList.toggle('grab', playable);
        const untouched = 1 - Math.max(state.egypt, state.sudan);
        show(marks, visible * clamp(1 - apart * 12) * untouched);
      } else show(marks, 0);
      // While the two maps are out, each one carries its own border.
      return 1 - fade(t, 1.4, 1.6, 4, 4.12);
    },
  };
};
