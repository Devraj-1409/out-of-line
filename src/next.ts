type Chapter = { section: HTMLElement; first: number; count: number };

/** The last line on every card says there's more, what it is, and how far into the story you are. A click goes there too. */
export function setupNext(steps: HTMLElement[], chapters: Chapter[], turn: (step: number) => void) {
  const part = (tag: string, text: string, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  for (const { section, first, count } of chapters)
    for (let i = first; i < first + count; i++) {
      const title = steps[i + 1].querySelector('h2, h3')!.textContent!;
      const ahead = `${i === first + count - 1 && section.nextElementSibling?.matches('.story') ? 'Next story' : 'Next'}: ${title}`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'next';
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v16M5 12.5l7 7 7-7" /></svg>';
      // Someone new to a story is told to scroll. A film scrolls by itself.
      if (i === first) button.append(part('span', 'Keep scrolling for the full story', 'by-hand'), part('span', ahead, 'by-film'));
      else button.append(part('span', ahead));
      button.append(part('small', `${i - first + 1} of ${count}`));
      button.addEventListener('click', () => turn(i + 1));
      steps[i].querySelector('.card')!.append(button);
    }

  let here: HTMLElement | undefined;
  return {
    /** p is the step the page is at. Only that card's arrow moves. */
    update(p: number) {
      const step = steps[Math.round(p)];
      if (step === here) return;
      here?.classList.remove('here');
      step.classList.add('here');
      here = step;
    },
  };
}
