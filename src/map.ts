import type { Pt } from './geo.ts';
import type { View } from './svg.ts';

export type Box = { west: number; south: number; east: number; north: number };

/** The smallest box around some lon/lat points, with a margin on every side as a share of its size. */
export function boxAround(points: Pt[], margin = 0): Box {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [dx, dy] = [(east - west) * margin, (north - south) * margin];
  return { west: west - dx, east: east + dx, south: south - dy, north: north + dy };
}

/**
 * Fits a lon/lat box into the part of the screen kept free for maps. Places this small can be drawn flat: each degree
 * of longitude is squashed by the cosine of the latitude, which keeps shapes true to within about half a percent.
 */
export function fitMap(box: Box, focus: View['focus']) {
  const [lon, lat] = [(box.west + box.east) / 2, (box.south + box.north) / 2];
  const squash = Math.cos((lat * Math.PI) / 180);
  /** Pixels per degree of latitude. */
  const size = Math.min(focus.w / ((box.east - box.west) * squash), focus.h / (box.north - box.south));
  const [cx, cy] = [focus.x + focus.w / 2, focus.y + focus.h / 2];
  return {
    at: (p: Pt): Pt => [cx + (p[0] - lon) * squash * size, cy - (p[1] - lat) * size],
    from: (p: Pt): Pt => [lon + (p[0] - cx) / (squash * size), lat - (p[1] - cy) / size],
    metresPerPixel: 111_195 / size,
  };
}
