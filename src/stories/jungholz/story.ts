import './style.css';
import { onFrame, siteTime } from '../../clock.ts';
import { clamp, lerp, resample, smooth, type Pt } from '../../geo.ts';
import { byId, calm, el, fade, set, show, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { DRAWINGS, LETTER, NUMBER, ROCK } from './drawings.ts';
import { borderLine, CLOSEST, cut, onTheGround, sayWidth, settled, THINGS, zoomed, type Lens, type Shape } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as Shape;
const G = onTheGround(D);
/** The first picture, in metres from the summit: all of Jungholz, and some of Austria below it. */
const FIRST = { west: -1990, east: 2150, north: -3560, south: 1750 };
/** Which way the western arm leaves the summit. Close up it is dead straight. */
const DOWN: Pt = G.west[1].map((v) => v / Math.hypot(...G.west[1])) as Pt;
const TILT = 8;

export const create: CreateStory = ({ under, over, redraw }) => {
  const art = (parent: Element, html: string) => {
    const g = el('g', { class: 'jungholz-thing' }, parent);
    g.innerHTML = html;
    return g;
  };
  const text = (parent: Element, words: string, cls: string) => el('text', { class: cls }, parent, words);

  const rock = art(under, ROCK);
  const number = art(over, NUMBER);
  const sketch = text(over, 'summit rock (sketch)', 'small');
  const letter = art(under, LETTER);

  const names = el('g', {}, over);
  const name = (words: string, more?: string) => {
    const node = el('g', {}, names);
    text(node, words, 'country');
    if (more) set(text(node, more, 'small'), { y: 19 });
    return node;
  };
  const labels = { jungholz: name('Jungholz', 'Austria'), austria: name('Austria'), west: name('Germany'), east: name('Germany') };
  type Label = keyof typeof labels;

  const summit = el('g', { class: 'jungholz-start' }, over);
  el('circle', { class: 'hole-dot', r: 7 }, summit);
  set(text(summit, 'Sorgschrofen', 'place'), { x: 34, y: -6 });
  const height = text(summit, '1,636 m', 'small');

  const things = THINGS.map((thing) => ({ ...thing, ...DRAWINGS[thing.id], node: art(over, DRAWINGS[thing.id].art), caption: text(over, thing.name, 'small') }));

  let view: View;
  let first: Lens = { at: [0, 0], perPixel: 1 };
  let closest = 1;
  let zoomAt: Pt = [0, 0];
  let rockLens = first;
  let letterLens = first;
  let need = 0;
  /** How far the letter lies below the crossing, in pixels. */
  let up = 0;
  /** The biggest a thing gets before it has to go, in pixels. */
  let biggest = 300;
  /** Where the names go, in pixels from the summit: on the way in, on the rock, and under the letter. */
  let spots: Record<Label, Pt[]>;

  /** How far in: 0 is the whole village, 1 a few millimetres. */
  let zoom = 0;
  let touched = false;
  /** Where the page was at the last redraw. The line follows it, so the zoom stays even while the page scrolls. */
  let now = 0;

  const zoomLens = (z: number): Lens => {
    const perPixel = zoomed(first.perPixel, closest, z);
    const k = settled(first.perPixel, perPixel);
    return { perPixel, at: [lerp(first.at[0], zoomAt[0], k), lerp(first.at[1], zoomAt[1], k)] };
  };
  function lensAt(t: number): Lens {
    if (t <= 1) return zoomLens(zoom * clamp(t));
    const [from, to] = t <= 2 ? [zoomLens(zoom), rockLens] : [rockLens, letterLens];
    const k = clamp(t <= 2 ? t - 1 : t - 2);
    return { perPixel: zoomed(from.perPixel, to.perPixel, k), at: [lerp(from.at[0], to.at[0], k), lerp(from.at[1], to.at[1], k)] };
  }

  const slider = byId<HTMLInputElement>('jungholz-slider');
  const width = byId<HTMLOutputElement>('jungholz-width');
  const button = byId<HTMLButtonElement>('jungholz-go');
  const result = byId('jungholz-result');
  let trip = 0;

  function setZoom(z: number, fromSlider = false) {
    zoom = clamp(z);
    if (!fromSlider) slider.value = String(Math.round(zoom * 1000));
    const metres = zoomLens(zoom).perPixel * view.focus.w;
    width.textContent = sayWidth(metres);
    slider.setAttribute('aria-valuetext', `${sayWidth(metres, true)} across`);
    const end = zoom > 0.998;
    const words = end ? 'Still no width. The two borders cross at a point, and a point has no size.' : '';
    if (result.textContent !== words) result.textContent = words;
    if (!trip) button.textContent = end ? 'Back out' : 'Take me in';
    redraw();
  }
  function stop() {
    cancelAnimationFrame(trip);
    trip = 0;
    setZoom(zoom);
  }
  slider.addEventListener('input', () => {
    touched = true;
    if (trip) stop();
    setZoom(Number(slider.value) / 1000, true);
  });
  button.addEventListener('click', () => {
    touched = true;
    if (trip) return stop();
    const [from, to] = [zoom, zoom > 0.998 ? 0 : 1];
    if (calm.matches) return setZoom(to);
    // Slow enough on the way in to meet everything, quick on the way out.
    const time = Math.abs(to - from) * (to ? 13_000 : 4500);
    const start = siteTime();
    const tick = (at: number) => {
      if (Math.abs(now - 1) > 0.45) return stop();
      const k = clamp((at - start) / time);
      // Off gently, then steady, then gently to a stop.
      setZoom(lerp(from, to, lerp(k, smooth(k), 0.5)));
      if (k < 1) trip = onFrame(tick);
      else stop();
    };
    button.textContent = 'Stop';
    trip = onFrame(tick);
  });

  const sized = (node: Element, [x, y]: Pt, size: number, turn = 0) => set(node, { transform: `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${turn}) scale(${size.toFixed(5)})` });

  return {
    place: { lon: D.point[0], lat: D.point[1] },
    scale: (t) => lensAt(t).perPixel,
    // Steps next to where we are share one line, so the view zooms evenly instead of melting from one size to the other.
    frames: () => [0, 1, 2, 3].map((step) => ({ line: borderLine(G, lensAt(Math.abs(step - now) < 1 ? now : step), need) })),
    // The loop on its two legs.
    sign: () => [...resample(cut(G.west, 1500), 30).reverse(), ...G.out, ...[...G.back].reverse(), ...resample(cut(G.east, 2300), 30)],

    layout(v: View) {
      view = v;
      const f = v.focus;
      const [cx, cy] = [f.x + f.w / 2, f.y + f.h / 2];
      const perPixel = Math.max((FIRST.east - FIRST.west) / f.w, (FIRST.south - FIRST.north) / f.h);
      first = { perPixel, at: [cx - (FIRST.east + FIRST.west) / 2 / perPixel, cy - (FIRST.south + FIRST.north) / 2 / perPixel] };
      need = Math.hypot(v.W, v.H) * perPixel + 300 * perPixel;
      closest = CLOSEST / f.w;
      zoomAt = [cx, f.y + f.h * 0.67];
      biggest = Math.min(f.h * 0.5, f.w * 0.5);
      const rockSize = Math.min(f.w * 0.56, f.h * 0.56);
      rockLens = { at: [cx, cy], perPixel: 1.1 / rockSize };
      const letterSize = Math.min(f.w * 0.82, v.wide ? f.h * 0.72 : 420, 620);
      // The letter lies in the middle, with the western arm running down through it and the crossing just above.
      up = letterSize * 0.73;
      const middle = cy + (v.wide ? 0.05 : 0.1) * f.h;
      letterLens = { at: [cx - (DOWN[0] / DOWN[1]) * up, middle - up], perPixel: 0.22 / letterSize };

      const k = v.wide ? Math.min(1, f.h / 700) : Math.min(0.6, f.h / 590);
      const r = rockSize / 2;
      const low = letterSize * 0.29 + up + (v.wide ? 62 : 32);
      const slope = DOWN[0] / DOWN[1];
      const onZoom: Record<Label, Pt> = { jungholz: [v.wide ? -255 * k : -134, -62 * k], austria: [66 * k, 190 * k], west: [-168 * k, 196 * k], east: [235 * k, 48 * k] };
      spots = {
        jungholz: [[0, -1750 / perPixel], onZoom.jungholz, [0, -r - (v.wide ? 46 : 34)], [0, -90]],
        austria: [onZoom.austria, onZoom.austria, [r * 0.42, r + (v.wide ? 50 : 32)], [slope * low + letterSize * 0.24, low]],
        west: [onZoom.west, onZoom.west, [-r * 1.0, r * (v.wide ? 1.05 : 1.12)], [slope * low - letterSize * 0.28, low]],
        east: [onZoom.east, onZoom.east, [r + (v.wide ? 90 : 51), r * 0.38], [300, 100]],
      };
      sketch.textContent = v.wide ? 'summit rock (sketch)' : 'sketch';
      set(height, { x: 34, y: v.wide ? 13 : 9 });
      // Start with the first thing to meet already in sight.
      if (!touched) zoom = Math.log((105 / (biggest * 0.5)) / perPixel) / Math.log(closest / perPixel);
      setZoom(zoom);
    },

    draw(t: number) {
      const at = clamp(t, 0, 3);
      if (Math.abs(at - now) > 1e-5) {
        now = at;
        redraw();
      }
      const lens = lensAt(at);
      const size = (metres: number) => metres / lens.perPixel;
      const seen = presence(t, 4);

      // The names glide along with the ground. "Jungholz" would have to cross the border, so it fades from place to place.
      const step = Math.min(Math.floor(at), 2);
      const start = settled(first.perPixel, zoomLens(zoom).perPixel);
      const inward = at <= 1 ? settled(first.perPixel, lens.perPixel) : start;
      for (const key of Object.keys(labels) as Label[]) {
        const s = spots[key];
        const between = (a: Pt, b: Pt, k: number): Pt => (key === 'jungholz' ? (k < 0.7 ? a : b) : [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]);
        const arrived = between(s[0], s[1], inward);
        const [x, y] = at <= 1 ? arrived : between(step === 1 ? arrived : s[step], s[step + 1], at - step);
        set(labels[key], { transform: `translate(${lens.at[0] + x} ${lens.at[1] + y})` });
      }
      const still = (k: number) => Math.max(clamp(1 - k * 4), clamp(k * 8 - 7));
      show(labels.jungholz, seen * still(inward) * (step === 1 && at > 1 ? still(at - 1) : 1) * fade(t, -1, -0.9, 2.05, 2.4));
      show(labels.east, seen * clamp(inward * 4 - 3) * fade(t, 0.3, 0.8, 2.05, 2.4));
      for (const key of ['austria', 'west'] as const) show(labels[key], seen);

      set(summit, { transform: `translate(${lens.at})` });
      show(summit, seen * fade(t, -0.4, -0.05, 0.05, 0.4));

      const near = fade(t, 0.35, 0.8, 1.45, 1.75);
      for (const thing of things) {
        const px = size(thing.size);
        const foot: Pt = [lens.at[0] + thing.aside * px, lens.at[1] - 0.45 * px];
        show(thing.node, near * fade(px, 14, 32, biggest, biggest * 1.45));
        show(thing.caption, near * fade(px, biggest / 4.5, biggest / 3.5, biggest * 0.86, biggest));
        if (px < 9 || px > biggest * 1.5) continue;
        sized(thing.node, foot, px / 100);
        thing.node.style.strokeWidth = `${clamp(px / 75, 1, 2.8)}px`;
        set(thing.caption, { x: foot[0], y: foot[1] - (thing.height * px) / 100 - 12 });
      }

      const onRock = fade(t, 1.65, 1.95, 2.05, 2.35);
      show(sketch, fade(t, 1.88, 1.98, 2.02, 2.12));
      set(sketch, { x: lens.at[0] - size(0.01), y: lens.at[1] - size(0.21) });
      for (const node of [rock, number]) {
        show(node, onRock);
        if (onRock) sized(node, lens.at, size(0.01));
        node.style.strokeWidth = '2.5px';
      }

      const posted = fade(t, 2.45, 2.92, 3.1, 3.5);
      show(letter, posted);
      if (posted) {
        // It slides in along the ground, at its true size.
        const far = (up / DOWN[1]) * letterLens.perPixel;
        sized(letter, [lens.at[0] + DOWN[0] * size(far), lens.at[1] + DOWN[1] * size(far)], size(0.001), TILT);
        letter.style.strokeWidth = '2px';
      }
    },
  };
};
