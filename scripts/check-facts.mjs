// Stops the build if any fact on the page is missing its proof.
// This proves a source is recorded, not that it was read correctly: a person still has to compare the quotes.
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../src/stories/${path}`, import.meta.url), 'utf8');
const problems = [];
const known = new Set();
const today = new Date().toISOString().slice(0, 10);
const order = JSON.parse(read('order.json'));
let sources = 0;

for (const story of order) {
  const facts = JSON.parse(read(`${story}/facts.json`));
  const used = new Set([...read(`${story}/text.html`).matchAll(/data-fact="([^"]*)"/g)].map((m) => m[1]));

  for (const fact of facts) {
    const say = (text) => problems.push(`${story}, ${fact.id}: ${text}`);
    if (known.has(fact.id)) say('this id is used twice');
    known.add(fact.id);
    if (!fact.claim?.trim()) say('has no claim');
    if (!used.delete(fact.id)) say('is never shown in the story');
    if ((fact.sources?.length ?? 0) < 2) say('needs at least two sources');

    for (const [i, source] of (fact.sources ?? []).entries()) {
      const n = `source ${i + 1}`;
      sources++;
      if (!source.title?.trim()) say(`${n} has no title`);
      if (!/^https:\/\//.test(source.url ?? '')) say(`${n} has no https link`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(source.checked ?? '') || source.checked > today) say(`${n} has no valid checked date`);
      if (source.kind === 'measurement') {
        if (!source.how?.trim()) say(`${n} doesn't say how it was measured`);
        continue;
      }
      if (!source.quote?.trim()) say(`${n} has no quote`);
      if (!source.lang) say(`${n} doesn't say what language it is in`);
      if (source.lang && source.lang !== 'en' && !source.translation?.trim()) say(`${n} needs an English translation`);
    }
  }
  for (const id of used) problems.push(`${story}, ${id}: is in the story but not in its facts.json`);
}

if (problems.length) {
  console.error(`Facts check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Facts check passed: ${order.length} stories, ${known.size} facts, ${sources} sources.`);
