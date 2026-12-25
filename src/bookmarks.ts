import { byId } from './svg.ts';

type Chapter = { id: string; section: HTMLElement; first: number; count: number };

/** One dot per story on a line down the side of the page (a list behind the Stories button on phones). `jump` takes the reader straight to that story. */
export function setupBookmarks(chapters: Chapter[], jump: (id: string) => void) {
  const list = byId('bookmark-list');
  const number = byId('bookmark-number');

  const dots = chapters.map(({ id, section }, i) => {
    const link = document.createElement('a');
    link.href = `#${id}`;
    link.dataset.jump = id;
    const part = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });
    link.append(part('b', String(i + 1)), part('span', section.querySelector('h2')!.textContent!), part('small', section.dataset.where!));
    const item = document.createElement('li');
    item.append(link);
    list.append(item);
    return link;
  });

  // Any link with data-jump works, including the names under the finished line on the last page.
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLElement | SVGElement>('[data-jump]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (list.matches(':popover-open')) list.hidePopover();
    jump(link.dataset.jump!);
  });

  let current = -2;
  return {
    /** p is the step the page is at. */
    update(p: number) {
      const now = chapters.findIndex((c) => p >= c.first - 0.5 && p < c.first + c.count - 0.5);
      if (now === current) return;
      current = now;
      dots.forEach((dot, i) => (i === now ? dot.setAttribute('aria-current', 'true') : dot.removeAttribute('aria-current')));
      number.textContent = now < 0 ? '' : String(now + 1);
    },
  };
}
