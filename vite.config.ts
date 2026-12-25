import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const read = (path: string) => readFileSync(new URL(`./src/stories/${path}`, import.meta.url), 'utf8');

/** Puts each story's text into index.html, in the order given by order.json. STORIES=baarle,gambia shows only those. */
const storyText = (): Plugin => ({
  name: 'story-text',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => {
      const ids: string[] = process.env.STORIES?.split(',') ?? JSON.parse(read('order.json'));
      return html.replace('<!-- stories -->', () => ids.map((id) => read(`${id}/text.html`)).join('\n'));
    },
  },
  hotUpdate({ file }) {
    if (!/stories\/(.+\/text\.html|order\.json)$/.test(file)) return;
    this.environment.hot.send({ type: 'full-reload' });
    return [];
  },
});

// GitHub Pages serves the docs folder as it is, so run the build before you push. Relative paths make it work from any address.
export default defineConfig({ base: './', build: { outDir: 'docs' }, plugins: [storyText()] });
