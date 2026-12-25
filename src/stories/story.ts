import type { Pt } from '../geo.ts';
import { fade, type View } from '../svg.ts';

/** One picture of the shared line, POINTS points long. `solid` is the stretch that is a real border; the rest is drawn thin. */
export type Frame = { line: Pt[]; solid?: [from: number, to: number] };

/** What every story hands back, so the page can lead the one line through it. */
export type Story = {
  /** Where it happens. The coordinates in the corner count towards this while the line travels. */
  place: { lat: number; lon: number };
  /** Metres on the ground per pixel, for the scale bar. t counts this story's steps from 0. */
  scale: (t: number) => number;
  /** Works out every position on screen. Called at the start and whenever the window changes size. */
  layout: (view: View) => void;
  /** The shared line at each of this story's steps, one per `.step` in text.html. Read on every redraw, so it may change while people play. */
  frames: () => Frame[];
  /**
   * Draws everything around the shared line. t counts steps from 0: below 0 the line is still arriving, and past the
   * last step it is on its way out. Returns how visible the shared line should be, if it isn't fully visible.
   */
  draw: (t: number, line: Pt[]) => number | void;
  /** The border on its own for the last page, running left to right. Any units, with y growing downwards. */
  sign: () => Pt[];
};

/** A layer under the line, a layer over it, a place for clip paths and patterns, and a way to ask for a redraw. */
export type Stage = { under: SVGGElement; over: SVGGElement; defs: SVGDefsElement; redraw: () => void };
export type CreateStory = (stage: Stage) => Story;

/** How visible a story's scenery is: it fades in just before the first step and out just after the last. */
export const presence = (t: number, steps: number) => fade(t, -0.4, -0.05, steps - 0.9, steps - 0.5);
