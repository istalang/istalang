/**
 * A program lowered after others over its std, taking over the std's entries they kept
 * (src/compiler/lowering/tables/std/std-lowering.ts), lowers to the Definition it lowers to with
 * nothing kept, whatever order it lowers its entries in: the sweep's compile, made after the
 * subjects before it in its slice, against the same checked program lowered again over a std
 * lowering of its own, the last pending entry first, and optimized as the compiler does.
 */

import { expect } from 'vitest';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { mainOf } from '../../../src/compiler/compile.ts';
import { lower } from '../../../src/compiler/lowering/lower.ts';
import { StdLowering } from '../../../src/compiler/lowering/tables/std/std-lowering.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import { encodeDefinition } from '../../../src/definition/definition.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, encodedOf } from '../swept.ts';

function loweredAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { program, entry } = compiledOf(subject);
  const main = mainOf(program, entry);
  if (main === undefined) {
    throw new Error(`${subject.name} has no main.`);
  }
  const alone = optimize(
    lower(checkProgram(program), main, { std: new StdLowering(), order: (count) => count - 1 }),
  );
  expect(encodeDefinition(alone).hash).toBe(encodedOf(subject).hash);
  return 1;
}

export const stdReuse: Check = { holds: { stating: loweredAlike, example: loweredAlike } };
