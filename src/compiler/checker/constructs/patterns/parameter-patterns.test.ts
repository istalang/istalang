/**
 * Parameter patterns (proposal 5 §5, note 11; §6.1): a function taking a parameter pattern runs to
 * the value of one destructuring in its first line (fast-check). What patterns check, refuse and
 * run is a conformance test (test/conformance/06-functions/01-function-declarations/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

describe('equivalence property: parameter pattern vs body destructuring (§5, note 11)', () => {
  interface PatternCase {
    readonly type: string;
    readonly paramPattern: string;
    readonly constPattern: string;
    readonly value: string;
    readonly expr: string;
  }

  const patternCases: fc.Arbitrary<PatternCase> = fc
    .tuple(
      fc.integer({ min: -50, max: 50 }),
      fc.integer({ min: -50, max: 50 }),
      fc.integer({ min: -50, max: 50 }),
      fc.boolean(),
    )
    .map(([a, b, c, useWhole]): PatternCase => {
      const basePattern = '(first, {x as px, ...rest})';
      const paramPattern = useWhole
        ? `${basePattern} as whole: (Int, { x: Int, y: Int, z: Int })`
        : `${basePattern}: (Int, { x: Int, y: Int, z: Int })`;
      // `{…}` is short for `struct{…}` in a parameter only (§6.1); a declaration writes it out.
      const constBase = '(first, struct{x as px, ...rest})';
      const constPattern = useWhole ? `${constBase} as whole` : constBase;
      const expr = useWhole
        ? 'first + px * 10 + rest.y * 100 + rest.z * 1000 + whole.0'
        : 'first + px * 10 + rest.y * 100 + rest.z * 1000';
      return {
        type: '(Int, { x: Int, y: Int, z: Int })',
        paramPattern,
        constPattern,
        value: `(${a}, struct{x: ${b}, y: ${c}, z: ${a + b}})`,
        expr,
      };
    });

  it('runs a function taking a parameter pattern to the exact same value as one destructuring in its first line', {
    timeout: slowTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(patternCases, async (testCase) => {
        const decls = lines(
          `fn byParam(${testCase.paramPattern}) -> Int:`,
          `  ${testCase.expr}`,
          `fn byConst(arg: ${testCase.type}) -> Int:`,
          `  const ${testCase.constPattern} = arg`,
          `  ${testCase.expr}`,
        );
        const body = `byParam(${testCase.value}) == byConst(${testCase.value})`;
        expect(await mainGives('Bool', body, decls)).toBe(true);
      }),
      { numRuns: 40 },
    );
  });
});
