/** The program the compiler refuses, and what it says of it: the example of refused.md, checked. */

import { checkExample, examplesOf, reportOf } from 'istalang/documentation';
import { coloredLines } from '../code/colored-lines.ts';
import type { Lines } from '../code/lines.ts';
import refusedText from './refused.md?raw';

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
