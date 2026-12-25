import { clamp } from './geo.ts';

/** The time everything on the page moves by, in milliseconds. A film at double speed makes it run twice as fast. */
let [time, last, pace] = [0, 0, 1];

export const siteTime = () => time;
export const setPace = (to: number) => void (pace = to);

/** Like requestAnimationFrame, but told the time above. When a slow phone can't keep up, everything slows down together. */
export function onFrame(step: (time: number) => void) {
  // It stands still while nothing moves, and picks up from now.
  if (performance.now() - last > 100) last = performance.now();
  return requestAnimationFrame((now) => {
    // Whatever else moves in this frame gets the same time.
    time += clamp(now - last, 0, 50) * pace;
    last = Math.max(last, now);
    step(time);
  });
}
