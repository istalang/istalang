/**
 * Which traits `Never` meets (§8.2, proposal 21 Rule 12): every trait none of whose requirements
 * runs without a value. A requirement taking a `Never` value can never be called, so code generic
 * over a type `Never` instantiates checks and runs; one callable with no value, a static function
 * or one whose parameters all hold values without a `Self`, isn't met, nor is a member-bounded
 * associated type, which `Never` gives no member for.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { notConforming } = checkerDiagnostics;

/** The codes `source` reports. */
function codesOf(source: string): readonly number[] {
  return reported(source).codes;
}

/** A program calling `generic`, a function constrained by `trait`, with a value of `Array<Never>`. */
function givenNever(trait: string, generic: string): string {
  return [
    trait,
    generic,
    'live async fn main() -> Int:',
    '  const xs: Array<Never> = []',
    '  use(xs)',
  ].join('\n');
}

/** A parameter's type, written in a requirement, and whether it holds no value at `Self = Never`. */
const parameterTypes = [
  ['Self', true],
  ['&Self', true],
  ['(Self, Int)', true],
  ['Int', false],
  ['Self?', false],
  ['Array<Self>', false],
  ['Box<Self>', true],
  ['Result<Self, Int>', false],
  ['Map<Self, Int>', false],
  ['fn(Self) -> Int', false],
] as const;

describe('a requirement runs without a value', () => {
  it('exactly when none of its parameters is empty with Self as Never (Rule 8)', () => {
    const requirements = fc.array(
      fc.array(fc.constantFrom(...parameterTypes), { minLength: 0, maxLength: 3 }),
      { minLength: 1, maxLength: 3 },
    );
    fc.assert(
      fc.property(requirements, (shapes) => {
        const functions = shapes.map((parameters, index) => {
          const written = parameters.map(([type], at) => `p${at}: ${type}`).join(', ');
          return `fn f${index}(${written}) -> Int`;
        });
        const source = givenNever(
          `struct Box<T> { v: T }\ntrait Shaped { ${functions.join(', ')} }`,
          'fn use<T: Shaped>(xs: Array<T>) -> Int: xs.length()',
        );
        const met = shapes.every((parameters) => parameters.some(([, empty]) => empty));
        expect(codesOf(source)).toEqual(met ? [] : [notConforming.code]);
      }),
      { numRuns: 40 },
    );
  });
});
