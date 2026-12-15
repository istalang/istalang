/**
 * Random code entries for codegen's control tests: small, ending in a `return`, every label inside
 * the entry, with jumps, branches, switches and `given`s going anywhere, so loops, irreducible ones
 * included, come up often.
 */

import fc from 'fast-check';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';

/** A random entry of `length` instructions, ending in a `return`, each label inside it. */
export const entries = fc.integer({ min: 2, max: 10 }).chain((length) => {
  const label = fc.nat(length - 1);
  const instruction: fc.Arbitrary<Instruction> = fc.oneof(
    label.map((target): Instruction => ({ kind: 'jump', target })),
    fc.tuple(label, label).map(
      ([whenTrue, whenFalse]): Instruction => ({
        kind: 'branch',
        condition: 0,
        whenTrue,
        whenFalse,
      }),
    ),
    fc
      .tuple(fc.array(label, { minLength: 1, maxLength: 3 }), fc.option(label, { nil: undefined }))
      .map(
        ([targets, otherwise]): Instruction =>
          otherwise === undefined
            ? { kind: 'switch', value: 0, targets }
            : { kind: 'switch', value: 0, targets, otherwise },
      ),
    label.map((target): Instruction => ({ kind: 'given', parameter: 0, target })),
    fc.constant<Instruction>({ kind: 'return', value: 0, releasing: [] }),
    fc.constant<Instruction>({ kind: 'letGo', registers: [] }),
  );
  return fc
    .array(instruction, { minLength: length - 1, maxLength: length - 1 })
    .map(
      (instructions): CodeFunction =>
        codeEntry([], [...instructions, { kind: 'return', value: 0, releasing: [] }]),
    );
});
