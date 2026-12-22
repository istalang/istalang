/** A program's coloured lines hold its text whole, whatever its tokens span. */

import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { coloredLines } from './colored-lines.ts';
import { lineWith } from './lines.ts';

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

it('points at the one line holding some words, and at none it can’t tell apart', () => {
  const lines = coloredLines('fn f(): 1\nfn g(): 2');
  expect(lineWith(lines, 'g()')).toBe(1);
  expect(() => lineWith(lines, 'fn')).toThrow('2 lines');
  expect(() => lineWith(lines, 'h()')).toThrow('0 lines');
});
