import type { CreateStory } from './story.ts';

// Every folder here is a story: story.ts draws it, text.html tells it, facts.json proves it, shape.json is its map.
// order.json decides which ones are on the page, and in what order.
const modules = import.meta.glob<{ create: CreateStory }>('./*/story.ts', { eager: true });

export const creators = Object.fromEntries(Object.entries(modules).map(([path, module]) => [path.split('/')[1], module.create]));
