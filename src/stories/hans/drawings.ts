import { el, set, show } from '../../svg.ts';
import type { Side } from './rules.ts';

const CLOTH = 'M1-102C16-108 30-96 46-101C54-103 60-104 68-102V-58C60-60 54-59 46-57C30-52 16-64 1-58Z';
const LEAF = [[0, -10], [1.9, -6.4], [3.9, -7.4], [3.1, -2.6], [5.6, -5.2], [6.2, -3.7], [9, -4.1], [8, -1.2], [9.6, -0.3], [4.9, 3.6], [5.5, 5.5], [0.5, 4.9], [0.5, 9.5]];
const ink = (side: Side) => (side === 'ca' ? 'fill-a' : 'fill-b');

/** A flag on its pole, standing on 0,0. */
export function makeFlag(parent: Element, side: Side) {
  const node = el('g', { class: 'hans-draw' }, parent);
  const cloth = el('g', {}, node);
  if (side === 'gl') {
    el('path', { class: 'fill-b', d: CLOTH }, cloth);
    el('path', { class: 'hans-cross', 'stroke-width': 8, d: 'M23-103V-60' }, cloth).style.vectorEffect = 'none';
    el('path', { class: 'hans-cross', 'stroke-width': 8, d: 'M2-80C16-86 30-74 46-79C54-81 60-82 67-80' }, cloth).style.vectorEffect = 'none';
  } else {
    el('path', { class: 'hans-blank', d: CLOTH }, cloth);
    el('path', { class: 'fill-a', d: 'M1-102C7-104.4 12-104.2 18-102.6V-59.6C12-61.4 7-60.6 1-58ZM51-102.2C57-103.6 62-103.4 68-102V-58C62-59.6 57-59.4 51-58.2Z' }, cloth);
    const half = LEAF.map(([x, y]) => `${x} ${y}`);
    const back = [...LEAF].reverse().map(([x, y]) => `${-x} ${y}`);
    el('path', { class: 'fill-a hans-leaf', d: `M${[...half, ...back].join('L')}Z`, transform: 'translate(34.5 -79) scale(1.5)' }, cloth);
  }
  el('path', { class: 'hans-edge', d: CLOTH }, cloth);
  el('path', { class: 'hans-pole', d: 'M0 0V-108' }, node);
  return {
    node,
    /** 0 is down and gone, 1 is at the top. */
    raise(up: number) {
      set(cloth, { transform: `translate(0 ${(1 - up) * 50})` });
      show(cloth, Math.min(1, up * 3));
    },
  };
}

/** A bottle standing on 0,0: whisky from Canada, schnapps from Denmark. Its top is at BOTTLE. */
export const BOTTLE = 50;
export function makeBottle(parent: Element, side: Side) {
  const node = el('g', { class: 'hans-draw' }, parent);
  if (side === 'ca') {
    el('path', { class: 'hans-paper', d: 'M-11 0V-25C-11-32-4-31-4-36V-44H4V-36C4-31 11-32 11-25V0Z' }, node);
    el('path', { class: ink(side), d: 'M-11-21H11V-8H-11Z' }, node);
    el('path', { class: 'hans-edge', d: 'M-11-21H11M-11-8H11' }, node);
  } else {
    el('path', { class: 'hans-paper', d: 'M-8 0V-27C-8-34-3.5-34-3.5-40V-44H3.5V-40C3.5-34 8-34 8-27V0Z' }, node);
    el('path', { class: ink(side), d: 'M-8-23H8V-9H-8Z' }, node);
    el('path', { class: 'hans-edge', d: 'M-8-23H8M-8-9H8' }, node);
  }
  el('path', { class: 'hans-ink', d: 'M-4-44H4V-50H-4Z' }, node);
  return node;
}

/** A helicopter flying to the right, with its belly on 0,0. */
export function makeHelicopter(parent: Element) {
  const node = el('g', { class: 'hans-draw' }, parent);
  const turned = el('g', {}, node);
  el('path', { class: 'hans-edge', d: 'M-18-12L-22 0M20-12L22 0' }, turned);
  el('path', { class: 'hans-pole', d: 'M-38 0H36Q44 0 47-6' }, turned);
  const paint = [
    el('path', { d: 'M-26-38L-100-50V-41L-30-24Z' }, turned),
    el('path', { d: 'M-104-40L-113-66H-101L-88-46Z' }, turned),
    el('path', { d: 'M-36-28C-36-46-20-56 4-56C28-56 46-42 47-26C47-16 39-12 26-12H-14C-28-12-36-18-36-28Z' }, turned),
  ];
  el('path', { class: 'hans-paper', d: 'M14-54C30-51 41-40 43-28H14Z' }, turned);
  el('path', { class: 'hans-paper', d: 'M-14-48H4V-32H-14Z' }, turned);
  el('path', { class: 'hans-pole', d: 'M4-56V-67' }, turned);
  const small = el('path', { class: 'hans-edge', d: 'M-104-69V-39' }, turned);
  const rotor = el('path', { class: 'hans-pole', d: 'M-84-68H84' }, node);
  return {
    node,
    /** How it looks right now: which way it faces (-1 to 1), how it leans, and where its blades are. */
    pose(side: Side, facing: number, lean: number, spin: number) {
      for (const p of paint) p.setAttribute('class', `${ink(side)} hans-hull`);
      set(turned, { transform: `rotate(${lean}) scale(${facing} 1)` });
      const wide = 0.3 + 0.7 * Math.abs(Math.cos(spin));
      set(rotor, { transform: `rotate(${lean}) translate(${4 * facing} 0) scale(${wide.toFixed(3)} 1)` });
      set(small, { transform: `translate(0 ${-54 * (1 - Math.abs(Math.sin(spin * 1.3)))}) scale(1 ${Math.abs(Math.sin(spin * 1.3)).toFixed(3)})` });
    },
  };
}
