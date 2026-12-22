/**
 * The programs the landing shows, each a part of a file in `programs/landing/`, coloured by the
 * compiler. That package is checked and tested whole, so nothing here can be out of date.
 */

import { checkExample, examplesOf, reportOf } from 'istalang/documentation';
import { coloredLines } from '../code-blocks/colored-lines.ts';
import { programPart } from '../docs/program-parts.ts';
import refusedText from './capabilities/refused.md?raw';
import type { Lines } from './code/code-lines.tsx';

const files: Readonly<Record<string, string>> = import.meta.glob('../../programs/landing/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The part `name` of the landing package's `file`. */
export function landingProgram(file: string, name: string): string {
  const text = files[`../../programs/landing/${file}`];
  if (text === undefined) {
    throw new Error(`The landing's package has no ${file}.`);
  }
  return programPart(text, name);
}

export const landingLines = (file: string, name: string): Lines =>
  coloredLines(landingProgram(file, name));

/** The program the compiler refuses, and what it says of it. */
export function refusedProgram(): { readonly lines: Lines; readonly report: string } {
  const [example] = examplesOf(refusedText, 'refused.md');
  if (example === undefined) {
    throw new Error('refused.md holds no example.');
  }
  const checked = checkExample(example);
  if (checked.refusal !== undefined) {
    throw new Error(`refused.md: ${checked.refusal}`);
  }
  return { lines: coloredLines(example.code), report: reportOf(checked) };
}
