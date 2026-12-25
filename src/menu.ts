import { byId } from './svg.ts';

/** The menu jumps to the parts of this one long page, and underlines the part you're in. `go` takes the reader there. */
export function setupMenu(go: (place: HTMLElement) => void) {
  // From the bottom of the page up.
  const parts = ['about', 'sources', 'home'].map((id) => byId(id));
  const links = [...document.querySelectorAll<HTMLElement>('#menu [data-go]')];

  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLElement>('[data-go]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go(byId(link.dataset.go!));
  });

  function update() {
    const { id } = parts.find((part) => part.getBoundingClientRect().top < innerHeight / 2) ?? parts[2];
    if (id === document.body.dataset.at) return;
    document.body.dataset.at = id;
    for (const link of links) {
      if (link.dataset.go === id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }
  addEventListener('scroll', update, { passive: true });
  update();
}
