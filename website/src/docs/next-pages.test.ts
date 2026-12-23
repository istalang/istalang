import { expect, it } from 'vitest';
import { nextSection } from './next-pages.ts';

const heads = new Map([
  ['how-to/deadlines', { title: 'Deadlines', description: 'What ends a wait.' }],
]);
const headOf = (slug: string) => heads.get(slug) ?? { title: '', description: '' };

it('lists each page a page leads to by its own title and description', () => {
  expect(nextSection(['how-to/deadlines'], headOf)).toContain(
    '\n- [Deadlines](/how-to/deadlines/): What ends a wait.',
  );
});

it('ends a page that leads nowhere with nothing', () => {
  expect(nextSection([], headOf)).toBe('');
});
