import { dist, lerp, type Pt } from './geo.ts';
import { byId, calm } from './svg.ts';

/** Where a finger would touch something: the middle, or the handle if it's a slider. */
function spot(thing: Element): Pt {
  const { left, top, width, height } = thing.getBoundingClientRect();
  if (!(thing instanceof HTMLInputElement)) return [left + width / 2, top + height / 2];
  const [lo, hi, value] = [thing.min, thing.max, thing.value].map(Number);
  // The handle is 16 pixels wide and stays inside the slider.
  return [left + 8 + ((value - lo) / (hi - lo)) * (width - 16), top + height / 2];
}

/** The hand that shows what Play is doing. It reaches for things, presses them and drags them along. */
export function makeHand() {
  const node = byId('hand');
  const [ring, fingers] = [...node.children];
  let on: Element | null = null;
  let at: Pt = [0, 0];
  let there = false;

  return {
    /** One frame, `dt` seconds after the last. The hand goes to `thing` and stays on it, or leaves if there's nothing. */
    follow(thing: Element | null, holding: boolean, dt: number) {
      node.classList.toggle('on', !!thing);
      node.classList.toggle('down', !!thing && holding && there);
      if (!thing) return void (on = null);
      const to = spot(thing);
      // It comes in from below, where your own hand would be.
      if (!on) at = [to[0] + 45, to[1] + 90];
      if (thing !== on) there = false;
      on = thing;
      const pull = there || calm.matches ? 1 : 1 - Math.exp(-dt / 0.11);
      at = [lerp(at[0], to[0], pull), lerp(at[1], to[1], pull)];
      there ||= dist(at, to) < 2;
      node.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
    },
    press() {
      fingers.animate({ transform: ['none', 'scale(0.8)', 'none'] }, 320);
      ring.animate({ transform: ['scale(0.3)', 'scale(1)'], opacity: [1, 0] }, { duration: 650, easing: 'ease-out' });
    },
  };
}
