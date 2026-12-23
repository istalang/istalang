/** A program's coloured lines hold its text whole, whatever its tokens span. */

import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { coloredLines } from './colored-lines.ts';
import { marksIn } from './lines.ts';

const programs = fileURLToPath(new URL('../../../programs/', import.meta.url));

const textOf = (code: string) =>
  coloredLines(code)
    .map((line) => line.map(({ text }) => text).join(''))
    .join('\n');

it.each(globSync('**/*.ista', { cwd: programs }))('%s keeps its text', (file) => {
  const code = readFileSync(`${programs}${file}`, 'utf8');
  expect(textOf(code)).toBe(code);
});

it('colours a string over several lines in each', () => {
  const lines = coloredLines('const text = `one\ntwo`');
  expect(lines[1]).toEqual([{ text: 'two`', color: 'var(--code-literal)' }]);
});

it('points at the one line holding each words, and at none it can’t tell apart', () => {
  const lines = coloredLines('fn f(): 1\nfn g(): 2');
  expect(marksIn(lines, ['g()', 'f()'])).toEqual(
    new Map([
      ['g()', 1],
      ['f()', 0],
    ]),
  );
  expect(() => marksIn(lines, ['g()', 'fn'])).toThrow('2 lines');
  expect(() => marksIn(lines, ['g()', 'h()'])).toThrow('No line');
});
