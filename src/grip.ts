import type { Pt } from './geo.ts';
import { el, set } from './svg.ts';

/**
 * A round handle people can drag with a mouse or a finger, or move with the arrow keys. `move` gets the place on screen
 * where they want it. The story decides where it really goes, and calls `place` to put it there.
 */
export function makeGrip(parent: Element, label: string, move: (to: Pt) => void, done?: () => void) {
  const node = el('g', { class: 'grip', tabindex: 0, role: 'button', 'aria-label': label }, parent);
  el('circle', { r: 22, class: 'hit' }, node);
  el('circle', { r: 9, class: 'dot' }, node);
  let at: Pt = [0, 0];
  let offset: Pt | null = null;
  node.addEventListener('pointerdown', (e) => {
    offset = [at[0] - e.clientX, at[1] - e.clientY];
    node.setPointerCapture(e.pointerId);
  });
  node.addEventListener('pointermove', (e) => offset && move([e.clientX + offset[0], e.clientY + offset[1]]));
  // Without this, phones scroll the page instead of moving the handle.
  node.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  for (const type of ['pointerup', 'pointercancel'] as const)
    node.addEventListener(type, () => {
      if (offset) done?.();
      offset = null;
    });
  node.addEventListener('keydown', (e) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Pt>)[e.key];
    if (!by) return;
    e.preventDefault();
    const step = e.shiftKey ? 20 : 6;
    move([at[0] + by[0] * step, at[1] + by[1] * step]);
    done?.();
  });
  return {
    node,
    place(p: Pt) {
      at = p;
      set(node, { transform: `translate(${p})` });
    },
  };
}
