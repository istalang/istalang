/**
 * A type `match` given a known subject always reduces (§4.6), over generated patterns and
 * subjects: each case's pattern matches it or fails, never leaving the use waiting, so a known use
 * is never a type lowering would meet unreduced; the fixed cases are conformance tests
 * (test/conformance/04-types/06-type-aliases/). A union pattern's members holding variables (`List<infer T>?` inside a type, a
 * recursive alias's members `Tree<infer T>` unfolds to) each take a member of the subject's, and a
 * variable standing whole takes what is left; a generic subject's undecided case stays undecided,
 * never failed. A union subject distributes, so a union pattern meets it whole only inside a type.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computedTypesIn, errorIn } from '../../src/compiler/checker/types/parts/type-parts.ts';
import { resolveWrittenTypes } from '../written-types.test-kit.ts';

const declarations = [
  'type List<T> = { head: T, tail: List<T>? }',
  'type IntList = { head: Int, tail: IntList? }',
  'type Tree<T> = T | Array<Tree<T>>',
  'struct Box<T> { value: T }',
];

/** `M<X>`: `pattern`'s case giving `result`, any other subject `Never`. */
function matchOf(pattern: string, result: string): readonly string[] {
  return ['type M<X> = match X:', `  case ${pattern}: ${result}`, '  case _: Never'];
}

describe('a type match given a known subject', () => {
  it('always reduces, whatever the pattern', () => {
    const patterns = [
      'List<infer T>',
      'List<infer T>?',
      'Array<infer T>?',
      'Array<infer T>',
      'infer T | None',
      'Tree<infer T>',
      'Box<infer T>',
      '(infer T, infer U)',
      'Map<String, infer T>',
      'infer T | infer U',
    ];
    const subjects = [
      'Int',
      'None',
      'Int?',
      'Int | String',
      'Array<Int>',
      'Array<Int>?',
      'IntList',
      'List<String>?',
      'Tree<Int>',
      'Box<Tree<Int>>',
      '(Int, String)',
      'Map<String, Int>',
      'Array<IntList>',
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...patterns),
        fc.constantFrom(...subjects),
        (pattern, subject) => {
          const { types } = resolveWrittenTypes(
            [`M<${subject}>`],
            [...declarations, ...matchOf(pattern, 'Int')],
          );
          const [reduced] = types;
          expect(reduced === undefined || errorIn(reduced) !== undefined).toBe(false);
          expect(computedTypesIn(reduced ?? { kind: 'error' }).map(({ kind }) => kind)).toEqual([]);
        },
      ),
      { numRuns: 130 },
    );
  });
});
