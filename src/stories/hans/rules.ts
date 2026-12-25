import { clamp, smooth } from '../../geo.ts';

export type Side = 'ca' | 'gl';

/** Denmark went first, in 1984. After that they took turns. */
export const turnOf = (visits: number): Side => (visits % 2 ? 'ca' : 'gl');

/** Whose flag is up after so many visits. Nobody's, to begin with. */
export const flagAfter = (visits: number): Side | null => (visits > 0 ? turnOf(visits - 1) : null);

/** What the card says after so many visits. */
export function sayVisit(visits: number): string {
  if (!visits) return '';
  if (visits === 1) return 'The Danish flag is up, with a bottle of schnapps next to it.';
  if (visits === 2) return 'Now the Canadian flag is up, with a bottle of whisky.';
  return `${flagAfter(visits) === 'ca' ? 'Canada' : 'Denmark'} again. That makes ${visits} flags, ${visits} bottles and no shots.`;
}

/** One visit by helicopter, from 0 to 1: fly in, put the new bottle down, move over to the old one, pick it up, fly off. */
export const VISIT = { there: 0.32, down: 0.44, over: 0.52, up: 0.62 };
/** The moment the new flag starts to rise. */
export const SWAP = 0.46;

const part = (p: number, from: number, to: number) => smooth(clamp((p - from) / (to - from)));

/** How far away the helicopter is: 1 is off the screen, 0 is overhead. */
export const away = (p: number) => 1 - part(p, 0, VISIT.there) + part(p, VISIT.up, 1);
/** How far down the hook hangs: 0 is right under the helicopter, 1 is where it reaches a bottle on the ground. */
export const hook = (p: number) => part(p, VISIT.there, VISIT.down) - part(p, VISIT.over, VISIT.up) - 0.16 * Math.sin(Math.PI * clamp((p - VISIT.down) / (VISIT.over - VISIT.down)));
/** 0 above the place for the new bottle, 1 above the old one. */
export const across = (p: number) => part(p, VISIT.down, VISIT.over);
/** The old flag comes down, then the new one goes up. */
export const oldFlag = (p: number) => 1 - part(p, 0.35, SWAP);
export const newFlag = (p: number) => part(p, SWAP, 0.58);
/** How much of the island has changed hands. */
export const spread = (p: number) => part(p, SWAP, 0.74);
