/**
 * A program lowered and left unoptimized shows what it shows optimized (src/compiler/optimizer/):
 * the same output, panic, trace and disposals in order. The one place code runs as lowering wrote
 * it; every other test runs what the compiler gives, optimized.
 */

import { expect } from 'vitest';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { mainOf } from '../../../src/compiler/compile.ts';
import { lower } from '../../../src/compiler/lowering/lower.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf } from '../swept.ts';

async function unoptimizedAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { program, entry } = compiledOf(subject);
  const main = mainOf(program, entry);
  if (main === undefined) {
    throw new Error(`${subject.name} has no main.`);
  }
  const unoptimized = lower(checkProgram(program), main);
  expect(await observeCompiled(unoptimized, subject)).toEqual(await observedOf(subject));
  return 1;
}

export const optimizing: Check = {
  holds: { stating: unoptimizedAlike, example: unoptimizedAlike },
};
