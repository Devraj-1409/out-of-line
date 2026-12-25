import './style.css';
import { onFrame, siteTime } from '../../clock.ts';
import { beyond, clamp, inRing, joinParts, leftSide, lerp, levelCuts, POINTS, smooth, toPath, type Pt } from '../../geo.ts';
import { boxAround, fitMap, type Box } from '../../map.ts';
import { makeShatter } from '../../shatter.ts';
import { byId, calm, el, fade, set, show, type View } from '../../svg.ts';
import { presence, type CreateStory } from '../story.ts';
import { allLoops, between, clip, DASIAR, ownerAt, WALK, type Cam, type Shape, type Side } from './rules.ts';
import raw from './shape.json';

const D = raw as unknown as Shape;
const LOOPS = allLoops(D);
/** Shares of the line: up from the south, along the border, and away to the south again. */
const SHARES = [12, POINTS - 24, 12];
const SOLID: [number, number] = [12, POINTS - 12];
const REGION = boxAround(D.border);
const PIECES: Box = { west: 88.54, east: 89.72, south: 25.92, north: 26.46 };
/** Most pieces are small and lie in the west, so the map starts close to those. The last step shows them all. */
const WEST: Box = { west: 88.57, east: 89.2, south: 26.1, north: 26.45 };
const NAMES: Record<Side, string> = { in: 'India', bd: 'Bangladesh' };
/** The countries on the way out of the jute field. */
const OUT: Side[] = ['in', 'bd', 'in', 'bd'];
const BALLOONS = 68;
/** Where the rows of jute stand, from back to front, as shares of the picture's height. You stand at 0. */
const JUTE = [-0.3, -0.17, -0.04, 0.45, 0.6, 0.75];

/** The same "random" number for the same seed, so the drawings never change. */
const chance = (seed: number) => {
  const v = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const pop = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Runs from 0 to 1 at an even pace. Returns a way to stop it. */
function run(ms: number, step: (v: number) => void) {
  if (calm.matches) {
    step(1);
    return () => {};
  }
  const start = siteTime();
  let id = onFrame(function tick(now) {
    const v = clamp((now - start) / ms);
    if (v < 1) id = onFrame(tick);
    step(v);
  });
  return () => cancelAnimationFrame(id);
}

export const create: CreateStory = ({ under, over, redraw }) => {
  // Between the second step and the last one the camera dives into the map, and the story draws the whole world itself.
  const world = el('g', {}, under);
  el('rect', { class: 'fill-b', width: '100%', height: '100%' }, world);
  const india = el('path', { class: 'fill-a', 'fill-rule': 'evenodd' }, world);
  const pieces = el('g', {}, under);
  const rings = LOOPS.map((l) => el('path', { class: `cooch-ring ${l.o === 'in' ? 'fill-a' : 'fill-b'}` }, pieces));
  const border = el('path', { class: 'line' }, world);

  const names = el('g', {}, over);
  const name = (text: string, cls: string, parent: Element = names) => el('text', { class: cls }, parent, text);
  const wideNames = [name('India', 'country'), name('Bangladesh', 'country')];
  const pieceNames = [name('India', 'country'), name('Bangladesh', 'country')];
  const lastNames = [name('India', 'country'), name('Bangladesh', 'country')];
  const nestNames = OUT.map((o) => name(NAMES[o], 'cooch-name'));
  const kept = el('g', {}, over);
  const dahagram = name('Dahagram', 'place', kept);
  const keptPointer = el('path', { class: 'measure' }, kept);

  // The jute field, and the person walking out of it.
  const jute = el('g', {}, over);
  const rows = JUTE.map(() => ({
    stems: el('path', { class: 'cooch-draw' }, jute),
    leaves: el('path', { class: 'cooch-draw cooch-fine cooch-paper' }, jute),
  }));
  const steps = el('path', { class: 'old-line' }, over);
  const walker = el('g', {}, over);
  const halo = el('path', { class: 'cooch-halo' }, walker);
  const body = el('path', { class: 'cooch-draw' }, walker);
  el('circle', { class: 'cooch-draw cooch-paper', r: 6, cy: -43 }, walker);
  el('path', { class: 'cooch-draw cooch-paper', d: 'M-13-45Q0-62 13-45Z' }, walker);

  // One enclave from close by.
  const life = el('g', {}, over);
  const road = el('path', { class: 'cooch-road' }, life);
  const tarmac = el('path', { class: 'cooch-tarmac' }, life);
  const dashes = el('path', { class: 'old-line' }, life);
  const footpath = el('path', { class: 'old-line' }, life);
  const wires = el('path', { class: 'cooch-draw cooch-fine' }, life);
  const pylons = el('path', { class: 'cooch-draw' }, life);
  const houses = el('path', { class: 'cooch-draw cooch-paper' }, life);
  const doors = el('path', { class: 'cooch-ink' }, life);
  const dasiar = name('Dasiar Chhara', 'place', life);
  const sketch = name('The road, pylons and houses are a sketch', 'small', life);

  const sweep = el('path', { class: 'measure' }, over);
  const balloons = Array.from({ length: BALLOONS }, () => el('path', { class: 'cooch-draw cooch-fine cooch-paper' }, over));

  let view: View;
  let wideLine: Pt[] = [];
  let line: Pt[] = [];
  let lastLine: Pt[] = [];
  let ground: Pt[] = [];
  /** Everything below is in the pixels of the second step's map. */
  let loops: { o: Side; r: Pt[]; box: [number, number, number, number]; mid: Pt; delay: number }[] = [];
  let walk: Pt[] = [];
  let anchor: Pt = [0, 0];
  let metresPerPixel = 1;
  let widePerPixel = 1;
  let home: Cam = { c: [0, 0], k: 1 };
  let last = home;
  let close = home;
  let nest: Cam[] = [home, home, home, home];
  let shatter: ReturnType<typeof makeShatter> = () => [];
  let drawnFor = '';

  const at = (p: Pt, cam: Cam): Pt => [anchor[0] + (p[0] - cam.c[0]) * cam.k, anchor[1] + (p[1] - cam.c[1]) * cam.k];
  const from = (p: Pt, cam: Cam): Pt => [cam.c[0] + (p[0] - anchor[0]) / cam.k, cam.c[1] + (p[1] - anchor[1]) / cam.k];

  // How far out of the field you are, and how far the night has come.
  const state = { goal: 0, out: 0, night: 0, struck: false, rise: 0 };
  let stopWalk = () => {};
  let stopNight = () => {};
  let stopRise = () => {};
  const stepButton = byId<HTMLButtonElement>('cooch-step');
  const strikeButton = byId<HTMLButtonElement>('cooch-strike');
  const trail = byId('cooch-trail');
  const after = byId('cooch-after');

  function tell() {
    trail.replaceChildren(
      ...OUT.slice(0, state.goal + 1).flatMap((o, i) => {
        const mark = document.createElement('mark');
        mark.className = o === 'in' ? 'a' : 'b';
        mark.textContent = NAMES[o];
        return i ? [", inside ", mark] : [mark];
      }),
    );
    stepButton.textContent = state.goal === 3 ? 'Start again' : 'Step outside';
  }
  function go(goal: number) {
    stopWalk();
    const start = state.out;
    state.goal = goal;
    tell();
    stopWalk = run(goal ? 1500 : 1900, (v) => {
      state.out = lerp(start, goal, smooth(v));
      redraw();
    });
  }
  stepButton.addEventListener('click', () => go(state.goal === 3 ? 0 : state.goal + 1));
  // Play starts back in the field.
  byId('cooch-nest').addEventListener('auto', () => state.goal && go(0));

  function strike() {
    if (state.struck) return;
    state.struck = true;
    strikeButton.textContent = 'Turn back the clock';
    stopNight = run(3400, (v) => {
      state.night = v;
      if (v === 1) {
        after.hidden = false;
        stopRise = run(9000, (w) => {
          state.rise = w;
          redraw();
        });
      }
      redraw();
    });
  }
  function rewind() {
    stopNight();
    stopRise();
    Object.assign(state, { struck: false, night: 0, rise: 0 });
    strikeButton.textContent = 'Strike midnight';
    after.hidden = true;
    redraw();
  }
  strikeButton.addEventListener('click', () => (state.struck ? rewind() : strike()));
  tell();

  function camera(t: number): Cam {
    if (t <= 1) return home;
    if (t >= 4) return last;
    if (t <= 2) return between(home, nestCam(), t - 1);
    // Back up to the whole map first, then down into another enclave.
    if (t <= 3) return t < 2.5 ? between(nestCam(), home, smooth((t - 2) * 2)) : between(home, close, smooth((t - 2.5) * 2));
    return between(close, last, t - 3);
  }
  function nestCam(): Cam {
    const i = Math.min(2, Math.floor(state.out));
    return between(nest[i], nest[i + 1], state.out - i);
  }

  /** Outlines grow as you come closer. The tiniest pieces get a thin one, or it would hide their colour. */
  function outlines(k: number) {
    loops.forEach(({ box }, i) => {
      const size = Math.max(box[2] - box[0], box[3] - box[1]) * k;
      set(rings[i], { 'stroke-width': lerp(size < 9 ? 0.7 : 1.4, 4.5, clamp(Math.log(k) / Math.log(8))) });
    });
  }

  /** Draws the border, the ground and all the loops as this camera sees them. */
  function paint(cam: Cam, whole: boolean) {
    const key = `${cam.c} ${cam.k} ${whole}`;
    if (key === drawnFor) return;
    drawnFor = key;
    const { W, H } = view;
    const cut = (r: Pt[]) => clip(r, -200, -200, W + 200, H + 200);
    if (whole) {
      set(india, { d: toPath(cut(ground.map((p) => at(p, cam))), true) });
      let d = '';
      let open = false;
      const seen = line.map((p) => at(p, cam));
      for (let i = SOLID[0] + 1; i < SOLID[1]; i++) {
        const [a, b] = [seen[i - 1], seen[i]];
        const on = Math.max(a[0], b[0]) > -50 && Math.min(a[0], b[0]) < W + 50 && Math.max(a[1], b[1]) > -50 && Math.min(a[1], b[1]) < H + 50;
        if (on) d += `${open ? '' : `M${a[0].toFixed(1)} ${a[1].toFixed(1)}`}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
        open = on;
      }
      set(border, { d });
    }
    outlines(cam.k);
    loops.forEach((l, i) => {
      const [x0, y0] = at([l.box[0], l.box[1]], cam);
      const [x1, y1] = at([l.box[2], l.box[3]], cam);
      const off = x1 < -20 || y1 < -20 || x0 > W + 20 || y0 > H + 20;
      const huge = x0 < -2000 || y0 < -2000 || x1 > W + 2000 || y1 > H + 2000;
      const r = off ? [] : l.r.map((p) => at(p, cam));
      set(rings[i], { d: toPath(huge ? cut(r) : r, true) });
    });
  }

  /** The free spot nearest to `near` where a label fits on one country's land without touching any border. */
  function room(cam: Cam, owner: Side, w: number, h: number, near: Pt, avoid: Pt[], withLoops = true): Pt | null {
    const f = view.focus;
    const edges: Pt[] = [...avoid];
    for (const l of [line, ...(withLoops ? loops.map((x) => x.r) : [])]) {
      let a = at(l[0], cam);
      for (let i = 1; i < l.length; i++) {
        const b = at(l[i], cam);
        const n = Math.min(400, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
        for (let q = 1; q <= n; q++) {
          const p: Pt = [lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n)];
          if (p[0] > f.x - 20 && p[0] < f.x + f.w + 20 && p[1] > f.y - 60 && p[1] < f.y + f.h + 60) edges.push(p);
        }
        a = b;
      }
    }
    const spots: Pt[] = [];
    for (let x = f.x + w / 2; x <= f.x + f.w - w / 2; x += 12) for (let y = f.y + h / 2; y <= f.y + f.h - h / 2; y += 10) spots.push([x, y]);
    const far = (p: Pt) => Math.hypot(p[0] - near[0], p[1] - near[1]);
    spots.sort((a, b) => far(a) - far(b));
    const all = withLoops ? loops : [];
    return (
      spots.find((s) => {
        if (edges.some((p) => Math.abs(p[0] - s[0]) < w / 2 + 12 && Math.abs(p[1] - s[1]) < h / 2 + 9)) return false;
        const p = from(s, cam);
        const here = all.filter(({ box }) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3]);
        return ownerAt(p, here, inRing(p[0], p[1], ground) ? 'in' : 'bd') === owner;
      }) ?? null
    );
  }
  /** Puts a label where there's room for it, in the largest of the given sizes that fits, or leaves it out. */
  function label(node: SVGTextElement, sizes: number[], place: (w: number, h: number) => Pt | null) {
    for (const size of sizes) {
      const p = place(node.textContent!.length * size * 0.56, size * 0.8);
      if (!p) continue;
      set(node, { x: p[0], y: p[1] + size * 0.33, 'font-size': size, display: '' });
      return;
    }
    set(node, { display: 'none' });
  }

  function drawJute(f: View['focus'], W: number) {
    const tall = view.wide ? 168 : 92;
    const gap = view.wide ? 62 : 38;
    const me = at(walk[0], nest[0]);
    rows.forEach((row, n) => {
      const y = me[1] + JUTE[n] * f.h;
      let [stems, leaves] = ['', ''];
      for (let i = -1; i * gap < W + gap; i++) {
        const seed = n * 100 + i;
        const x = (i + (n % 2) / 2 + (chance(seed) - 0.5) * 0.5) * gap;
        if (n === 2 && Math.abs(x - me[0]) < (view.wide ? 52 : 34)) continue;
        const [h, lean] = [tall * (0.85 + 0.3 * chance(seed + 0.3)), (chance(seed + 0.6) - 0.5) * 14];
        const foot = y + (chance(seed + 0.8) - 0.5) * 14;
        const up = (s: number): Pt => [x + lean * s * s, foot - h * s];
        stems += `M${x} ${foot}Q${x} ${foot - h / 2} ${up(1)}`;
        [0.5, 0.61, 0.72, 0.82, 0.91, 0.98].forEach((s, k) => {
          const [px, py] = up(s);
          const side = k % 2 ? 1 : -1;
          const l = tall * (0.24 - 0.022 * k);
          leaves += `M${px} ${py}q${side * l * 0.7} ${-l * 0.3} ${side * l} ${l * 0.5}q${-side * l * 0.75} ${-l * 0.02} ${-side * l} ${-l * 0.5}Z`;
        });
      }
      set(row.stems, { d: stems });
      set(row.leaves, { d: leaves });
    });
  }

  let edgeOfLife: Pt[] = [];
  function drawLife(W: number) {
    const small = !view.wide;
    const own = LOOPS.findIndex((l) => l.id === DASIAR);
    const ring = loops[own].r.map((p) => at(p, close));
    const mid = at(loops[own].mid, close);
    const [top, bottom] = [Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];
    const east = Math.max(...ring.map((p) => p[0]));
    /** Where a level line from the east first meets the enclave. */
    const shore = (y: number): Pt => [Math.max(...levelCuts(y, ring)), y];
    const end = shore(lerp(top, bottom, 0.66));
    const roadLine = `M${W + 40} ${end[1] + (small ? 34 : 90)}C${W - 60} ${end[1] + (small ? 30 : 84)} ${lerp(end[0], W, 0.5)} ${end[1]} ${end[0] + 3} ${end[1]}`;
    for (const node of [road, tarmac, dashes]) set(node, { d: roadLine });
    set(footpath, { d: `M${end}Q${lerp(end[0], mid[0], 0.5)} ${end[1] - 26} ${lerp(end[0], mid[0], 0.8)} ${end[1] - 4}` });

    // Pylons come in from the east. The last one stands at the edge, and its wires go nowhere.
    const h = small ? 54 : 104;
    const foot = lerp(top, bottom, 0.3);
    const first = shore(foot)[0] + h * 0.34;
    const span = small ? 84 : 150;
    const feet = Array.from({ length: Math.ceil((W + span - first) / span) + 1 }, (_, i): Pt => [first + i * span, foot - i * (small ? 3 : 8)]);
    const arms = [[0.17, -0.78], [0.23, -0.6]];
    set(pylons, {
      d: feet.map(([x, y]) => {
        const p = (dx: number, dy: number) => `${x + dx * h} ${y + dy * h}`;
        return `M${p(-0.15, 0)}L${p(-0.05, -0.55)}L${p(0, -1)}L${p(0.05, -0.55)}L${p(0.15, 0)}M${p(-0.12, -0.17)}L${p(0.08, -0.36)}M${p(0.12, -0.17)}L${p(-0.08, -0.36)}${arms
          .map(([dx, dy]) => `M${p(-dx, dy)}L${p(dx, dy)}`)
          .join('')}`;
      }).join(''),
    });
    set(wires, {
      d: feet.slice(1).flatMap(([x, y], i) =>
        arms.flatMap(([dx, dy]) => [-1, 1].map((s) => {
          const [a, b] = [[feet[i][0] + s * dx * h, feet[i][1] + dy * h], [x + s * dx * h, y + dy * h]];
          return `M${a}Q${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2 + h * 0.2} ${b}`;
        })),
      ).join(''),
    });

    const size = small ? 15 : 27;
    const width = ring.reduce((m, p) => Math.min(m, p[0]), Infinity);
    const spots = [[0.3, 0.5], [0.33, 0.8], [0.5, 0.46], [0.62, 0.58]].map(([x, y]): Pt => [lerp(width, east, x), lerp(top, bottom, y)]);
    set(houses, { d: spots.map(([x, y]) => `M${x - size / 2} ${y}v${-size * 0.55}h${size}v${size * 0.55}ZM${x - size * 0.7} ${y - size * 0.55}L${x} ${y - size * 1.1}L${x + size * 0.7} ${y - size * 0.55}Z`).join('') });
    set(doors, { d: spots.map(([x, y]) => `M${x - size * 0.1} ${y}v${-size * 0.35}h${size * 0.22}v${size * 0.35}Z`).join('') });

    const block = (x0: number, y0: number, x1: number, y1: number) => {
      const out: Pt[] = [];
      for (let x = x0; x <= x1; x += 8) for (let y = y0; y <= y1; y += 8) out.push([x, y]);
      return out;
    };
    edgeOfLife = [
      ...block(first - h * 0.3, foot - h * 1.2, W, foot + 8),
      ...block(end[0], end[1] - 14, W, end[1] + (small ? 44 : 104)),
      ...spots.flatMap(([x, y]) => block(x - size, y - size * 1.2, x + size, y + 4)),
      ...block(lerp(end[0], mid[0], 0.8), end[1] - 20, end[0], end[1] + 4),
    ];
  }

  function balloonsAt(t: number) {
    const start = at(loops[LOOPS.findIndex((l) => l.id === DASIAR)].mid, last);
    const seen = fade(t, 3.9, 4, 4.05, 4.3);
    const r = view.wide ? 7 : 4.5;
    balloons.forEach((node, i) => {
      const go = clamp((state.rise - chance(i) * 0.4) / 0.6);
      const on = go > 0 && go < 1 ? seen : 0;
      show(node, on);
      if (!on) return;
      const spread = (chance(i + 0.5) - 0.5) * (view.wide ? 300 : 150) * smooth(clamp(go * 1.6));
      const x = Math.min(start[0] + spread + Math.sin(go * 9 + i) * 7, view.W - 14);
      const y = start[1] - go ** 1.25 * (start[1] + 60);
      const s = r * clamp(go * 8);
      set(node, { d: `M${x} ${y + s * 1.2}C${x - s * 1.5} ${y} ${x - s * 1.1} ${y - s * 1.4} ${x} ${y - s * 1.4}S${x + s * 1.5} ${y} ${x} ${y + s * 1.2}q${s * 0.5} ${s} 0 ${s * 2}` });
    });
  }

  return {
    place: { lat: 26.2, lon: 88.95 },
    scale: (t) => (t < 1 ? 1 / lerp(1 / widePerPixel, 1 / metresPerPixel, clamp(t)) : metresPerPixel / camera(t).k),
    // From the second step on, the camera moves instead of the line.
    frames: () => [wideLine, line, line, line, lastLine].map((l) => ({ line: l, solid: SOLID })),
    sign() {
      const [a, b] = [430, 1010];
      const flat = ([x, y]: Pt): Pt => [x * 0.8975, -y];
      const out = D.border.slice(a, b);
      // The line steps out to the two biggest pieces, goes round them, and comes back.
      for (const id of [0, D.dahagram]) {
        const ring = D.loops[id].r.slice(0, -1);
        let [best, on, start] = [Infinity, 0, 0];
        out.forEach((p, i) => ring.forEach((q, j) => {
          const d = Math.hypot((p[0] - q[0]) * 0.8975, p[1] - q[1]);
          if (d < best) [best, on, start] = [d, i, j];
        }));
        out.splice(on + 1, 0, ...ring.slice(start), ...ring.slice(0, start + 1), out[on]);
      }
      return out.map(flat);
    },

    layout(v: View) {
      view = v;
      const { W, H, focus: f } = v;
      anchor = [f.x + f.w / 2, f.y + f.h / 2];
      drawnFor = '';
      const wide = fitMap(REGION, f);
      const map = fitMap(WEST, f);
      [widePerPixel, metresPerPixel] = [wide.metresPerPixel, map.metresPerPixel];
      const whole = (to: (p: Pt) => Pt) => {
        const b = D.border.map(to);
        const [first, end] = [b[0], b[b.length - 1]];
        // The real border goes on southwards at both ends, so the thin line does too.
        return joinParts([[[first[0] - 30, H + 90], first], b, [end, [end[0] + 30, H + 90]]], SHARES);
      };
      wideLine = whole(wide.at);
      line = whole(map.at);
      const middle: Pt = [W / 2, H / 2];
      ground = leftSide([beyond(line[0], middle), ...line, beyond(line[POINTS - 1], middle)], middle);

      loops = LOOPS.map((l) => {
        const r = l.r.map(map.at);
        const [xs, ys] = [r.map((p) => p[0]), r.map((p) => p[1])];
        const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        return { o: l.o, r, box, mid: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], delay: 0 };
      });
      walk = WALK.map(map.at);
      shatter = makeShatter(loops.map((l) => l.r));

      home = { c: anchor, k: 1 };
      const camFor = (b: Box): Cam => {
        const m = fitMap(b, f);
        return { k: map.metresPerPixel / m.metresPerPixel, c: map.at([(b.west + b.east) / 2, (b.south + b.north) / 2]) };
      };
      last = camFor(PIECES);
      lastLine = line.map((p) => at(p, last));
      const dasiarBox = boxAround(D.loops[DASIAR].r);
      close = camFor({ ...dasiarBox, west: dasiarBox.west - 0.004, east: dasiarBox.east + 0.032, south: dasiarBox.south - 0.006, north: dasiarBox.north + 0.006 });
      // The field is 27.6 metres deep at its middle. That has to reach the farthest corner of the screen.
      const corner = Math.hypot(Math.max(anchor[0], W - anchor[0]), Math.max(anchor[1], H - anchor[1]));
      nest = [
        { c: walk[0], k: map.metresPerPixel / (26 / corner) },
        camFor({ west: 88.7597, east: 88.7646, south: 26.1466, north: 26.1511 }),
        camFor({ west: 88.7555, east: 88.7735, south: 26.1405, north: 26.1555 }),
        camFor(boxAround([...D.nest[2].r, WALK[3]], 0.06)),
      ];

      // Midnight comes from the east, as it does on the real Earth.
      loops.forEach((l) => (l.delay = 1 - clamp((at(l.mid, last)[0] - f.x) / f.w)));

      const country = v.wide ? 22 : 17;
      const spot = (x: number, y: number): Pt => [f.x + f.w * x, f.y + f.h * y];
      // The first map is the second one, seen from further away.
      const whole0: Cam = { k: map.metresPerPixel / wide.metresPerPixel, c: map.at([(REGION.west + REGION.east) / 2, (REGION.south + REGION.north) / 2]) };
      label(wideNames[0], [country], (w, h) => room(whole0, 'in', w, h, spot(0.62, 0.1), [], false));
      label(wideNames[1], [country], (w, h) => room(whole0, 'bd', w, h, spot(0.45, 0.8), [], false));
      label(pieceNames[0], [country], (w, h) => room(home, 'in', w, h, spot(0.6, 0.08), []));
      label(pieceNames[1], [country], (w, h) => room(home, 'bd', w, h, spot(0.4, 0.92), []));
      label(lastNames[0], [country], (w, h) => room(last, 'in', w, h, spot(0.6, 0.08), []));
      label(lastNames[1], [country], (w, h) => room(last, 'bd', w, h, spot(0.4, 0.92), []));
      const dahagramAt = at(loops[LOOPS.findIndex((l) => l.id === D.dahagram)].mid, last);
      const ownRing = loops[LOOPS.findIndex((l) => l.id === D.dahagram)].r.map((p) => at(p, last));
      // On a phone there's no room beside it, so the name hangs below the border on a pointer.
      label(dahagram, [v.wide ? 17 : 15], (w, h) =>
        v.wide ? room(last, 'in', w, h, [dahagramAt[0], dahagramAt[1] - 30], ownRing, false) : room(last, 'bd', w, h, [dahagramAt[0], dahagramAt[1] + 62], [], false),
      );
      set(keptPointer, { d: v.wide ? '' : `M${dahagramAt}V${Number(dahagram.getAttribute('y')) - 16}` });
      drawJute(f, W);
      nestNames.forEach((node, i) => {
        const me = at(walk[i], nest[i]);
        const person: Pt[] = [];
        for (let x = -24; x <= 24; x += 8) for (let y = -60; y <= 8; y += 8) person.push([me[0] + x, me[1] + y]);
        const back = i ? at(walk[i - 1], nest[i]) : me;
        for (let q = 0; q <= 40; q++) person.push([lerp(back[0], me[0], q / 40), lerp(back[1], me[1], q / 40)]);
        const sizes = v.wide ? [64, 52, 40, 30, 22] : i ? [40, 32, 24, 17] : [34];
        label(node, sizes, (w, h) =>
          i ? room(nest[i], OUT[i], w, h, i === 3 ? spot(0.75, 0.3) : [me[0], me[1] - 90], person) : [anchor[0], anchor[1] + (v.wide ? 60 : 30)],
        );
      });
      drawLife(W);
      label(dasiar, [v.wide ? 17 : 15], (w, h) => room(close, 'in', w, h, at(loops[LOOPS.findIndex((l) => l.id === DASIAR)].mid, close), edgeOfLife));
      label(sketch, [v.wide ? 14 : 12], (w, h) => room(close, 'bd', w, h, spot(0.6, 1), edgeOfLife));
      redraw();
    },

    draw(t: number, now: Pt[]) {
      const cam = camera(t);
      const whole = t > 1.0005 && t < 3.9995;
      show(world, whole ? 1 : 0);

      if (t < 1) {
        drawnFor = '';
        const flying = t > 0.04;
        show(pieces, flying ? 1 : 0);
        if (flying) {
          const [start, end] = [shatter(now, 0), shatter(line, 1)];
          outlines(1);
          start.forEach((piece, i) => {
            const k = pop(clamp((t - 0.06 - 0.44 * chance(i)) / 0.5));
            // Tiny pieces fly by larger than life, so you can see their colours, and shrink as they land.
            const { box, mid } = loops[i];
            const big = 1 + (Math.max(1, Math.min(12, 30 / Math.max(box[2] - box[0], box[3] - box[1]))) - 1) * Math.sin(Math.PI * clamp(k)) ** 2;
            const e = end[i];
            set(rings[i], {
              d: toPath(piece.map(([x, y], j): Pt => [lerp(x, mid[0] + (e[j][0] - mid[0]) * big, k), lerp(y, mid[1] + (e[j][1] - mid[1]) * big, k)]), true),
            });
          });
        }
      } else {
        show(pieces, fade(t, 0.9, 1, 4.2, 4.45));
        paint(cam, whole);
      }

      // Scrolling back past the last step puts the clock back; scrolling on lets midnight strike by itself.
      if (t < 3.5 && state.struck) rewind();
      if (t > 4.02 && t < 4.5) strike();
      rings.forEach((ring, i) => {
        const gone = LOOPS[i].id === D.dahagram ? 0 : smooth(clamp((state.night * 1.18 - loops[i].delay) / 0.18));
        show(ring, 1 - gone);
        const [x, y] = at(loops[i].mid, cam);
        const swell = 1 + 0.3 * gone;
        ring.setAttribute('transform', gone && gone < 1 ? `translate(${x} ${y}) scale(${swell}) translate(${-x} ${-y})` : '');
      });
      const sweeping = state.night > 0 && state.night < 1;
      show(sweep, sweeping ? fade(state.night, 0, 0.04, 0.8, 0.86) * fade(t, 3.8, 4, 4.1, 4.3) : 0);
      const x = view.focus.x + view.focus.w * (1 - (state.night * 1.18 - 0.09));
      set(sweep, { d: `M${x} -10V${view.H + 10}` });
      balloonsAt(t);

      show(names, presence(t, 5));
      for (const n of wideNames) show(n, fade(t, -0.4, -0.05, 0.05, 0.3));
      for (const n of pieceNames) show(n, fade(t, 0.8, 1, 1.03, 1.2));
      for (const n of lastNames) show(n, fade(t, 3.8, 4, 4.1, 4.4) * (sweeping ? 1 - fade(state.night, 0, 0.05, 0.85, 1) : 1));
      show(kept, clamp(state.night * 5 - 4) * fade(t, 3.8, 4, 4.1, 4.4));

      const nestOn = fade(t, 1.85, 2, 2.02, 2.15);
      nestNames.forEach((n, i) => show(n, nestOn * clamp(1 - Math.abs(state.out - i) * 4)));
      // The stalks shrink with the field they stand in.
      const size = cam.k / nest[0].k;
      show(jute, fade(t, 1.75, 1.95, 2.05, 2.25) * clamp((size - 0.04) / 0.16));
      const foot = at(walk[0], cam);
      set(jute, { transform: `translate(${foot}) scale(${size}) translate(${-anchor[0]} ${-anchor[1]})` });

      const leg = Math.min(2, Math.floor(state.out));
      const here: Pt = [0, 1].map((k) => lerp(walk[leg][k], walk[leg + 1][k], state.out - leg)) as Pt;
      const me = at(here, cam);
      show(walker, nestOn);
      show(steps, nestOn * clamp(state.out * 3));
      const swing = 7 + 5 * Math.sin(state.out * Math.PI * 12) * (state.out % 1 ? 1 : 0);
      const pose = `M0-36V-19M${-swing} 0L0-19L${swing} 0M-9-23L0-33L9-24`;
      set(halo, { d: pose });
      set(body, { d: pose });
      set(walker, { transform: `translate(${me})${view.wide ? '' : ' scale(0.8)'}` });
      set(steps, { d: toPath([...walk.slice(0, leg + 1), here].map((p) => at(p, cam))) });

      show(life, fade(t, 2.88, 3, 3.02, 3.14));
      const c = at(close.c, cam);
      set(life, { transform: `translate(${c}) scale(${cam.k / close.k}) translate(${-anchor[0]} ${-anchor[1]})` });

      return whole ? 0 : 1;
    },
  };
};
