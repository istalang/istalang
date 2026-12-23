import { expect, it } from 'vitest';
import { nextPages, nextSection } from './next-pages.ts';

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

it('leads from a page read in order to the one after it, then to those it names', () => {
  expect(nextPages('tutorials/approval', ['how-to/deadlines'])).toEqual([
    'tutorials/payment',
    'how-to/deadlines',
  ]);
  expect(nextPages('how-to/deadlines', ['how-to/reminders'])).toEqual(['how-to/reminders']);
});

it('refuses a named page the reader has been to, or is led to anyway', () => {
  expect(() => nextPages('tutorials/payment', ['tutorials/approval'])).toThrow('comes before it');
  expect(() => nextPages('tutorials/payment', ['tutorials/agent'])).toThrow('right after');
});
