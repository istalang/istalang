/**
 * Proposal 20 (docs/proposals/done/20-trailing-lambdas.md, §6.5): the short form, the block and the
 * lambda passed in parentheses run alike, reading what they name when they run (fast-check). The
 * behaviour table's rows are conformance tests (test/conformance/06-functions/05-trailing-lambdas/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';

describe('a trailing lambda runs as the lambda it is', () => {
  const kept = [
    'fn add(x: Int, y: Int) -> Int: x + y',
    'fn sub(x: Int, y: Int) -> Int: x - y',
    'fn keep(esc f: fn() -> Int) -> fn() -> Int: f',
  ];

  it('runs the short form, a block and a lambda alike, reading variables when called', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -50, max: 50 }),
        fc.integer({ min: -50, max: 50 }),
        fc.constantFrom('add', 'sub'),
        async (a, b, callee) => {
          const call = `${callee}(a, ${b})`;
          const forms = [`keep ${call}`, `keep { ${call} }`, `keep(fn(): ${call})`];
          const outcomes = await Promise.all(
            forms.map((form) =>
              mainGives(
                'Int',
                [`let a = ${a}`, `const f = ${form}`, 'a = a + 1', 'f()'].join('\n'),
                kept.join('\n'),
              ),
            ),
          );
          const expected = callee === 'add' ? a + 1 + b : a + 1 - b;
          expect(outcomes).toEqual([expected, expected, expected]);
        },
      ),
      { numRuns: 6 },
    );
  });
});
