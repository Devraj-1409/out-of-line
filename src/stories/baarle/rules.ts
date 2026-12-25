/** The drawn house, in its own units: x runs along the wall from the border (0), y grows downwards from the pavement. */
export const WALL = 225;
export const DOOR = 40;

export type Side = 'nl' | 'both' | 'be';

/** A house belongs where its front door is. If the border runs through the door itself, it belongs to both. */
export const sideOf = (door: number): Side => (Math.abs(door) < DOOR ? 'both' : door < 0 ? 'nl' : 'be');

/** The ground-floor windows share out whatever wall the door leaves free on each side. */
export function windowsBeside(door: number, plate: number): { x: number; width: number }[] {
  const beside = DOOR + plate;
  return [
    [-WALL + 18, door - beside],
    [door + beside, WALL - 18],
  ].map(([from, to]) => ({ x: (from + to) / 2, width: Math.max(0, Math.min(140, to - from)) }));
}
