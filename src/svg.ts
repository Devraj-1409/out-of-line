import { onFrame, siteTime } from './clock.ts';
import { clamp } from './geo.ts';

/** The screen, the part of it the map should fill (the rest is for the text), and how far down the cards stop. */
export type View = { W: number; H: number; wide: boolean; dock: number; focus: { x: number; y: number; w: number; h: number } };

export function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
  text?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

export const set = (node: Element, attrs: Record<string, string | number>) => {
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
};

/**
 * A stretch of water: flat colour with waves on top. 'sea' belongs to nobody. 'shallows' lets the colours of the two
 * sides shine through, for water the border runs through. Returns a function that sets its outline.
 */
export function water(parent: Element, kind: 'sea' | 'shallows') {
  const nodes = [el('path', { class: kind }, parent), el('path', { fill: 'url(#waves)' }, parent)];
  for (const node of nodes) set(node, { 'fill-rule': 'evenodd' });
  return (d: string) => nodes.forEach((node) => set(node, { d }));
}

export function show(node: SVGElement | HTMLElement, opacity: number) {
  node.style.opacity = opacity.toFixed(3);
  node.style.visibility = opacity < 0.005 ? 'hidden' : 'visible';
}

/** Rises from 0 to 1 between a and b, then falls back to 0 between c and d. */
export const fade = (p: number, a: number, b: number, c = 98, d = 99) => Math.min(clamp((p - a) / (b - a)), 1 - clamp((p - c) / (d - c)));

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Runs from one number to another, slowing down towards the end unless told to go `evenly`. */
export function tween(from: number, to: number, ms: number, step: (v: number) => void, evenly = false) {
  if (calm.matches) return step(to);
  const start = siteTime();
  const tick = (now: number) => {
    const t = clamp((now - start) / ms);
    step(from + (to - from) * (evenly ? t : 1 - (1 - t) ** 3));
    if (t < 1) onFrame(tick);
  };
  onFrame(tick);
}

export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
