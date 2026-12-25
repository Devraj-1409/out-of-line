import { clamp, lerp, smooth } from './geo.ts';
import { byId, calm } from './svg.ts';

/** One stretch of the film. `run` hears how far along it is, from 0 to 1. */
type Shot = { seconds: number; run?: (k: number) => void; reading?: boolean };

const GLIDE = 3;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** What a card says right now, line by line. */
const lines = (step: Element) =>
  [...step.querySelectorAll('.card :is(h2, h3, p, li, label)')].map((n) => (n.closest('[hidden]') ? '' : n.textContent!));
/** Time to read at about four words a second, plus a moment to look over. */
const read = (text: string, moment: number): Shot => ({ reading: true, seconds: words(text) && moment + words(text) / 4 });

/**
 * One move from a step's data-auto. "gambia-fire 1s" presses that button and waits a second. "stack=100 3s" slides that
 * slider to 100 in three seconds. Anything that's neither gets an `auto` event, and its story knows what to do.
 */
function move(text: string): Shot {
  const [target, time] = text.trim().split(' ');
  const [id, value] = target.split('=');
  const node = byId(id);
  const seconds = parseFloat(time);
  if (node instanceof HTMLInputElement) {
    const [from, to] = [Number(node.value), Number(value)];
    return {
      seconds: from === to || calm.matches ? 0 : seconds,
      run(k) {
        node.value = String(lerp(from, to, lerp(k, smooth(k), 0.5)));
        node.dispatchEvent(new Event('input'));
        if (k === 1) node.dispatchEvent(new Event('change'));
      },
    };
  }
  let pressed = false;
  return {
    seconds,
    run() {
      if (pressed) return;
      pressed = true;
      if (!(node instanceof HTMLButtonElement)) return void node.dispatchEvent(new Event('auto'));
      node.classList.add('tapped');
      node.addEventListener('animationend', () => node.classList.remove('tapped'), { once: true });
      node.click();
    },
  };
}

type Page = {
  /** Which step the page is at, as in main.ts. */
  at: () => number;
  /** Goes back to the title. */
  rewind: () => void;
};

/**
 * Play Story. The page scrolls by itself, waits while you read each card, and plays with everything too. Any scroll,
 * touch or key pauses it, and Play carries on from wherever you are.
 */
export function setupFilm(steps: HTMLElement[], page: Page) {
  const button = byId('play');
  let reel: Generator<Shot, void> | null = null;
  let shot: Shot;
  let playing = false;
  let [spent, before, seat, frame] = [0, 0, 0, 0];

  /** How much further the page has to scroll until this step's card is where it stops. */
  const ahead = (step: HTMLElement) => step.getBoundingClientRect().top - parseFloat(getComputedStyle(step.querySelector('.card')!).top) + 1;
  const glide = (step: HTMLElement): Shot => {
    const from = scrollY;
    const run = (k: number) => scrollTo({ top: lerp(from, scrollY + ahead(step), smooth(k)), behavior: 'instant' });
    return { seconds: calm.matches ? 0 : GLIDE, run };
  };
  /** A shot that keeps the whole card in view, also when more words appear on it. */
  const beside = (step: HTMLElement, shot: Shot): Shot => ({
    ...shot,
    run(k) {
      shot.run?.(k);
      const more = ahead(step);
      if (more > 1) scrollBy({ top: calm.matches ? more : Math.max(1, more / 8), behavior: 'instant' });
    },
  });

  /** Everything that happens from this step to the end. If its card is already in place, it starts with the playing. */
  function* film(first: number, inPlace: boolean): Generator<Shot, void> {
    for (const step of steps.slice(first)) {
      if (!inPlace) {
        yield glide(step);
        if (step === steps.at(-1)) return;
        yield beside(step, read(lines(step).join(' '), 1.2));
      }
      inPlace = false;
      let said = lines(step);
      for (const text of step.dataset.auto?.split(',') ?? []) {
        yield beside(step, move(text));
        const says = lines(step);
        yield beside(step, read(says.filter((line, i) => line !== said[i]).join(' '), 0.6));
        said = says;
      }
    }
  }

  function next() {
    spent = 0;
    const { value, done } = reel!.next();
    if (done) reel = null;
    else shot = value;
    return !done;
  }

  function tick(now: number) {
    // The page isn't where the film left it, so somebody would rather look around.
    if (Math.abs(scrollY - seat) > 3) return pause();
    spent += clamp(now - before, 0, 100) / 1000;
    before = now;
    const k = shot.seconds ? clamp(spent / shot.seconds) : 1;
    shot.run?.(k);
    seat = scrollY;
    button.style.setProperty('--k', String(shot.reading ? k : 0));
    if (k === 1 && !next()) return pause();
    frame = requestAnimationFrame(tick);
  }

  function play() {
    if (reel && Math.abs(scrollY - seat) <= 3) {
      // Whoever presses Play again has read enough.
      if (shot.reading && !next()) return;
    } else {
      if (page.at() > steps.length - 1.5) page.rewind();
      const p = page.at();
      const near = Math.round(p);
      const inPlace = near > 0 && Math.abs(p - near) < 0.02;
      reel = film(inPlace ? near : Math.floor(p) + 1, inPlace);
      next();
    }
    playing = true;
    seat = scrollY;
    before = performance.now();
    frame = requestAnimationFrame(tick);
    dress();
  }
  function pause() {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(frame);
    dress();
  }

  let lock: WakeLockSentinel | null | undefined;
  /** Nobody touches the screen during a film, so phones would switch it off. */
  async function stayAwake() {
    void lock?.release();
    lock = null;
    if (!playing || document.hidden) return;
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (!playing) void lock?.release();
  }
  function dress() {
    document.body.classList.toggle('playing', playing);
    button.querySelector('span')!.textContent = playing ? 'Pause' : 'Play';
    void stayAwake();
  }

  for (const node of document.querySelectorAll('[data-play]')) node.addEventListener('click', () => (playing ? pause() : play()));
  const interrupt = (e: Event) => {
    if (!playing || (e.target instanceof Element && e.target.closest('[data-play]'))) return;
    // Like in any player, the space bar pauses. It shouldn't scroll as well.
    if (e instanceof KeyboardEvent && e.key === ' ') e.preventDefault();
    if (!(e instanceof KeyboardEvent) || !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) pause();
  };
  for (const type of ['pointerdown', 'wheel', 'keydown'] as const) addEventListener(type, interrupt, { capture: true, passive: type === 'wheel' });
  addEventListener('popstate', pause);
  document.addEventListener('visibilitychange', stayAwake);
}
