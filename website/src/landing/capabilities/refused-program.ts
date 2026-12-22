/** The program the compiler refuses, and what it says of it: the example of refused.md, checked. */

import { checkExamples, reportOf } from 'istalang/documentation';
import { coloredLines } from '../code/colored-lines.ts';
import type { Lines } from '../code/lines.ts';
import refusedText from './refused.md?raw';

export function refusedProgram(): { readonly lines: Lines; readonly report: string } {
  const [checked] = checkExamples(refusedText, '', 'refused.md');
  if (checked === undefined) {
    throw new Error('refused.md holds no example.');
  }
  if (checked.refusal !== undefined) {
    throw new Error(`refused.md: ${checked.refusal}`);
  }
  return { lines: coloredLines(checked.example.code), report: reportOf(checked) };
}
