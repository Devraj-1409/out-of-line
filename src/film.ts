import { onFrame, setPace, siteTime } from './clock.ts';
import { clamp, lerp, smooth } from './geo.ts';
import { makeHand } from './hand.ts';
import { byId, calm } from './svg.ts';

/** One stretch of the film. `run` hears how far along it is, from 0 to 1. */
type Shot = {
  seconds: number;
  run?: (k: number) => void;
  reading?: boolean;
  /** Seconds of it that are over already. */
  spent?: number;
  /** What Play's hand is on, and whether it holds on to it. */
  on?: () => Element | null;
  holding?: boolean;
};

/** Seconds for the page to bring the next card in, during the film and when somebody asks for it. */
const [GLIDE, TURN] = [2.4, 1.6];
/** How long a card is there before the film starts to play with it. The rest of the reading comes afterwards. */
const LOOK = 2.2;
/** Time for the hand to get to something, and to press it. */
const [REACH, PRESS] = [0.7, 0.5];
const SPEEDS = [1, 1.5, 2];

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** What a card says right now, line by line. */
const lines = (step: Element) =>
  [...step.querySelectorAll('.card :is(h2, h3, p, li, label)')].map((n) => (n.closest('[hidden]') ? '' : n.textContent!));
/** Seconds it takes to read at about four words each, plus a moment to look over. */
const reading = (text: string, moment: number) => words(text) && moment + words(text) / 4;

/**
 * One move from a step's data-auto. "gambia-fire 1s" presses that button and waits a second. "stack=100 3s" slides that
 * slider to 100 in three seconds. Anything that's neither gets an `auto` event, and its story knows what to do. If that's
 * dragging something, the story puts the class `held` on its handle meanwhile, and the hand goes there.
 */
function* move(text: string, press: () => void): Generator<Shot, void> {
  const [target, time] = text.trim().split(' ');
  const [id, value] = target.split('=');
  const node = byId(id);
  const seconds = parseFloat(time);
  const on = () => node;
  if (node instanceof HTMLInputElement) {
    const [from, to] = [Number(node.value), Number(value)];
    if (from === to) return;
    yield { seconds: REACH, on };
    const run = (k: number) => {
      node.value = String(lerp(from, to, lerp(k, smooth(k), 0.5)));
      node.dispatchEvent(new Event('input'));
      if (k === 1) node.dispatchEvent(new Event('change'));
    };
    return yield { seconds: calm.matches ? 0 : seconds, run, on, holding: true };
  }
  let done = false;
  const once = (act: () => void) => () => {
    if (!done) act();
    done = true;
  };
  if (!(node instanceof HTMLButtonElement))
    return yield { seconds, run: once(() => node.dispatchEvent(new Event('auto'))), on: () => document.querySelector('.grip.held'), holding: true };
  yield { seconds: REACH, on };
  const push = () => {
    press();
    node.classList.add('tapped');
    node.addEventListener('animationend', () => node.classList.remove('tapped'), { once: true });
    node.click();
  };
  yield { seconds: PRESS, run: once(push), on };
  // The hand gets out of the way, so you can see what that did.
  yield { seconds: Math.max(0, seconds - PRESS) };
}

type Page = {
  /** Which step the page is at, as in main.ts. */
  at: () => number;
  /** Goes back to the title. */
  rewind: () => void;
};

/**
 * Play Story. The page scrolls by itself, plays with everything, and waits while you read each card. Any scroll, touch
 * or key pauses it, and Play carries on from wherever you are.
 */
export function setupFilm(steps: HTMLElement[], page: Page) {
  const [button, speedButton] = [byId('play'), byId('speed')];
  const hand = makeHand();
  let reel: Generator<Shot, void> | null = null;
  let shot: Shot;
  /** The page is moving by itself. That's either the film, or only a turn to the next card. */
  let rolling = false;
  let playing = false;
  let speed = 1;
  let [spent, before, seat, frame, stopped] = [0, 0, 0, 0, 0];
  /** The card the page is at and since when, so nobody waits for what they have already read. */
  let [card, since] = [-1, 0];

  const box = (node: Element) => node.getBoundingClientRect();
  const cardOf = (step: HTMLElement) => step.querySelector<HTMLElement>('.card');
  const after = (step: HTMLElement) => steps[steps.indexOf(step) + 1];
  /** How far down the screen a step's card stops. */
  const stop = (step: HTMLElement) => parseFloat(getComputedStyle(cardOf(step)!).top);
  /** How much further the page has to scroll until this step's card is there. */
  const ahead = (step: HTMLElement) => box(step).top - stop(step) + 1;
  const scroll = (top: number) => scrollTo({ top, behavior: 'instant' });

  /** How far the page can scroll before anything on the screen moves, if this step's card is in place. */
  function idle(step?: HTMLElement) {
    const here = step && cardOf(step);
    if (!here || ahead(step) > 1) return 0;
    const leaves = box(step).bottom - parseFloat(getComputedStyle(step).paddingBottom) - box(here).bottom;
    return Math.max(0, Math.min(leaves, box(after(step)).top - innerHeight));
  }
  /** Brings a step's card in. The screen starts to move at once, without the bit where the card before it stands still. */
  function glide(step: HTMLElement, seconds: number): Shot {
    const from = scrollY + idle(steps[steps.indexOf(step) - 1]);
    return { seconds: calm.matches ? 0 : seconds, run: (k) => scroll(lerp(from, scrollY + ahead(step), smooth(k))) };
  }
  /** Puts a step's card back in place if it has begun to leave. */
  function back(step: HTMLElement): Shot {
    const from = scrollY;
    const by = Math.max(stop(step) - box(cardOf(step)!).top, innerHeight - box(after(step)).top);
    return by > 2 ? { seconds: calm.matches ? 0 : 0.6, run: (k) => scroll(from - by * smooth(k)) } : { seconds: 0 };
  }
  /** A shot that keeps the whole card in view, also when more words appear on it. */
  const beside = (step: HTMLElement, shot: Shot): Shot => ({
    ...shot,
    run(k) {
      shot.run?.(k);
      const more = ahead(step);
      if (more > 1) scrollBy({ top: calm.matches ? more : Math.max(1, more / 8), behavior: 'instant' });
    },
  });

  /** Everything that happens from this step to the end. `read` is for how many seconds its card has been in place, if it is. */
  function* film(first: number, read?: number): Generator<Shot, void> {
    for (const step of steps.slice(first)) {
      yield read === undefined ? glide(step, GLIDE) : back(step);
      if (step === steps.at(-1)) return;
      const wait = (seconds: number, spent = 0) => beside(step, { reading: true, seconds, spent });
      const moves = step.dataset.auto?.split(',') ?? [];
      let said = lines(step);
      const all = reading(said.join(' '), 1.2);
      const look = moves.length ? Math.min(all, LOOK) : 0;
      yield wait(look, read);
      for (const text of moves) {
        for (const shot of move(text, hand.press)) yield beside(step, shot);
        // Sliding something back to its start only gets it ready for the next move.
        if (text.includes('=0 ')) continue;
        const says = lines(step);
        yield wait(reading(says.filter((line, i) => line !== said[i]).join(' '), 0.6));
        said = says;
      }
      yield wait(all - look, (read ?? 0) - look);
      read = undefined;
    }
  }
  /** Turns to one step's card, like a page. */
  function* leaf(step: HTMLElement): Generator<Shot, void> {
    yield glide(step, TURN);
    const title = step.querySelector<HTMLElement>('h2, h3')!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }

  function next() {
    const { value, done } = reel!.next();
    if (done) reel = null;
    else [shot, spent] = [value, Math.max(0, value.spent ?? 0)];
    return !done;
  }

  function tick(now: number) {
    // The page isn't where the film left it, so somebody would rather look around.
    if (Math.abs(scrollY - seat) > 3) return pause();
    const dt = (now - before) / 1000;
    before = now;
    spent += dt;
    const k = shot.seconds ? clamp(spent / shot.seconds) : 1;
    shot.run?.(k);
    hand.follow(shot.on?.() ?? null, !!shot.holding, dt);
    seat = scrollY;
    button.style.setProperty('--k', String(shot.reading ? k : 0));
    if (k === 1 && !next()) return pause();
    frame = onFrame(tick);
  }
  function roll() {
    cancelAnimationFrame(frame);
    rolling = true;
    seat = scrollY;
    dress();
    before = siteTime();
    frame = onFrame(tick);
  }

  function play() {
    // It may be in the middle of turning to another card.
    if (rolling) pause();
    if (reel && Math.abs(scrollY - seat) <= 3) {
      // It goes on where it stopped. If that was for reading, some of the waiting is done.
      if (shot.reading) spent += (performance.now() - stopped) / 1000;
    } else {
      if (page.at() > steps.length - 1.5) page.rewind();
      const p = page.at();
      const here = Math.floor(p + 0.02);
      // The next card may have begun to come in. If there's something to play with on this one, that goes first.
      const stay = here > 0 && p - here < (steps[here].dataset.auto ? 0.4 : 0.02);
      reel = stay ? film(here, here === card ? (performance.now() - since) / 1000 : 0) : film(here + 1);
      next();
    }
    playing = true;
    roll();
  }
  function pause() {
    if (!rolling) return;
    if (!playing) reel = null;
    rolling = playing = false;
    stopped = performance.now();
    cancelAnimationFrame(frame);
    hand.follow(null, false, 0);
    dress();
  }

  let lock: Promise<WakeLockSentinel | null> | undefined;
  /** Nobody touches the screen during a film, so phones would switch it off. */
  function stayAwake() {
    if (playing && !document.hidden) lock ??= navigator.wakeLock?.request('screen').catch(() => null);
    else {
      void lock?.then((held) => held?.release());
      lock = undefined;
    }
  }
  function dress() {
    document.body.classList.toggle('playing', playing);
    button.querySelector('span')!.textContent = playing ? 'Pause' : 'Play';
    speedButton.querySelector('b')!.textContent = `${speed}×`;
    setPace(playing ? speed : 1);
    // The page scrolls more smoothly by hand if nobody listens in like this.
    if (rolling) addEventListener('wheel', wheel, { capture: true, passive: false });
    else removeEventListener('wheel', wheel, { capture: true });
    stayAwake();
  }

  let [pushed, lastPush] = [0, 0];
  /** Fingers resting on a touchpad scroll a tiny bit all the time. Only a real scroll stops the film. */
  function wheel(e: WheelEvent) {
    if (e.timeStamp - lastPush > 400) pushed = 0;
    lastPush = e.timeStamp;
    pushed += (Math.abs(e.deltaX) + Math.abs(e.deltaY)) * (e.deltaMode ? 30 : 1);
    if (pushed < 30) e.preventDefault();
    else pause();
  }
  const interrupt = (e: Event) => {
    if (!rolling || (e.target instanceof Element && e.target.closest('[data-play], #speed, .next'))) return;
    // Like in any player, the space bar pauses. It shouldn't scroll as well.
    if (e instanceof KeyboardEvent && e.key === ' ') e.preventDefault();
    if (!(e instanceof KeyboardEvent) || !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) pause();
  };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, interrupt, { capture: true });
  addEventListener('popstate', pause);
  document.addEventListener('visibilitychange', stayAwake);

  for (const node of document.querySelectorAll('[data-play]')) node.addEventListener('click', () => (playing ? pause() : play()));
  speedButton.addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    dress();
  });

  return {
    /** Goes to a step's card. A film that's playing carries on from there. */
    turn(i: number) {
      reel = playing ? film(i) : leaf(steps[i]);
      next();
      roll();
    },
    /** p is the step the page is at. */
    update(p: number) {
      if (Math.round(p) !== card) [card, since] = [Math.round(p), performance.now()];
    },
  };
}
