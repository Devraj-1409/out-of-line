type Source = { title: string; url: string; checked: string; lang?: string; quote?: string; translation?: string; how?: string };
type Fact = { id: string; claim: string; note?: string; sources: Source[] };

const facts = Object.values(import.meta.glob<Fact[]>('./stories/*/facts.json', { eager: true, import: 'default' })).flat();
type Chapter = { id: string; section: HTMLElement };

function node(tag: string, text = '', cls = '', kids: Node[] = []): HTMLElement {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  n.append(...kids);
  return n;
}
const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const day = (iso: string) => dates.format(new Date(`${iso}T12:00:00`));

function details(fact: Fact): Node[] {
  const out: Node[] = fact.sources.map((s) => {
    const link = node('a', s.title) as HTMLAnchorElement;
    link.href = s.url;
    link.target = '_blank';
    link.rel = 'noopener';
    const quote = node('blockquote', s.quote ?? s.how);
    if (s.quote) quote.lang = s.lang ?? 'en';
    return node('div', '', 'source', [link, quote, ...(s.translation ? [node('p', `In English: ${s.translation}`)] : []), node('small', `Checked ${day(s.checked)}`)]);
  });
  if (fact.note) out.push(node('p', fact.note, 'note'));
  return out;
}

/** Numbers the source markers in the text, opens them on click, and lists everything at the end, one fold per story. */
export function setupReceipts(chapters: Chapter[]) {
  const all = new Map(facts.map((f) => [f.id, f]));
  const panel = document.getElementById('receipt')!;
  const folds = new Map(
    chapters.map(({ id, section }, i) => {
      const list = node('ol') as HTMLOListElement;
      const count = section.querySelectorAll('a.src').length;
      const title = node('summary', '', '', [node('strong', `${i + 1} ${section.querySelector('h2')!.textContent}`), node('small', `${count} facts`)]);
      document.getElementById('receipt-list')!.append(node('details', '', '', [title, list]));
      return [id, list];
    }),
  );

  document.querySelectorAll<HTMLAnchorElement>('a.src').forEach((marker, i) => {
    const fact = all.get(marker.dataset.fact!)!;
    const before = marker.previousSibling;
    if (before instanceof Text) {
      const words = before.data.trimEnd();
      const cut = words.lastIndexOf(' ') + 1;
      before.data = words.slice(0, cut);
      const keep = node('span', words.slice(cut), 'keep');
      marker.replaceWith(keep);
      keep.append(marker);
    }
    marker.href = `#fact-${fact.id}`;
    marker.textContent = String(i + 1);
    marker.setAttribute('aria-label', `Sources for fact ${i + 1}`);
    marker.addEventListener('click', (e) => {
      e.preventDefault();
      panel.replaceChildren(node('strong', fact.claim), ...details(fact));
      panel.showPopover();
      if (innerWidth < 900) return panel.removeAttribute('style');
      const at = marker.getBoundingClientRect();
      const top = Math.max(16, Math.min(at.top - 40, innerHeight - panel.offsetHeight - 16));
      panel.style.left = `${Math.min(at.right + 16, innerWidth - panel.offsetWidth - 16)}px`;
      panel.style.top = `${top}px`;
    });
    const item = node('li', '', '', [node('strong', fact.claim), ...details(fact)]);
    item.id = `fact-${fact.id}`;
    const list = folds.get(marker.closest('.story')!.id)!;
    if (!list.children.length) list.start = i + 1;
    list.append(item);
  });
}
