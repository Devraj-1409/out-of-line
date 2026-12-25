/** The time everything on the page moves by. It runs with the real one, or faster while a film plays at double speed. */
let pace = 1;
let [real, mine] = [performance.now(), performance.now()];

export const siteTime = (at = performance.now()) => mine + (at - real) * pace;

export function setPace(to: number) {
  [mine, real] = [siteTime(), performance.now()];
  pace = to;
}

/** Like requestAnimationFrame, but told the time above. */
export const onFrame = (step: (time: number) => void) => requestAnimationFrame((at) => step(siteTime(at)));
