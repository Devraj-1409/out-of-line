import { joinParts, type Pt } from './geo.ts';
import { el, set, show, type View } from './svg.ts';
import { wind } from './winding.ts';

type Entry = { id: string; name: string; sign: () => Pt[] };

/** The last page: every border joined into one line, each with its name, which leads back to its story. */
export function createFinale(over: SVGGElement, entries: Entry[]) {
  const layer = el('g', {}, over);
  const names = entries.map(({ id, name }, i) => {
    const link = el('a', { href: `#${id}`, 'data-jump': id, class: 'finale-name' }, layer);
    return { area: el('rect', { class: 'hit' }, link), text: el('text', { class: 'small' }, link, `${i + 1} ${name}`) };
  });

  return {
    show: (opacity: number) => {
      show(layer, opacity);
      layer.style.display = opacity ? '' : 'none';
    },

    layout({ W, wide, focus: f }: View): Pt[] {
      const columns = Math.min(3, Math.ceil(Math.sqrt(entries.length)));
      const label = wide ? 34 : 22;
      const height = f.h / Math.ceil(entries.length / columns);
      const { parts, shares, cells } = wind(entries.map((e) => e.sign()), f, W, columns, f.y + (height - label) / 2, label);
      cells.forEach((cell, i) => {
        set(names[i].text, { x: cell.centre[0], y: cell.y + cell.h - label * 0.4 });
        set(names[i].area, { x: cell.x, y: cell.y, width: cell.w, height: cell.h });
      });
      return joinParts(parts, shares);
    },
  };
}
