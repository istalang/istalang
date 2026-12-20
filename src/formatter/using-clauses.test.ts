/**
 * Formatting a signature's context clause, `using{…}`, `using Ctx`, `using S`, each maybe `as c`
 * (§6.3): braces right after `using`, as after a struct's name; a name a space apart; reparsing to
 * the tree printed.
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

describe('using clauses', () => {
  it('prints every clause form on functions, lambdas and function types, as written', () => {
    const text = lines(
      'shape Ctx { g: Int }',
      '',
      'fn f(x: Int) using{ g: Int, h: String? } -> Int: x + g',
      '',
      'fn k() using Ctx as c -> Int: c.g',
      '',
      'fn m<S: {}>(body: fn() using S -> Int) -> Int: 1',
      '',
      'fn n(): fn(x: Int) using{ g: Int } as c: x + c.g',
    );
    expect(formatText(text)).toBe(text);
    const { actual, expected } = roundTripOf(text);
    expect(actual).toEqual(expected);
  });
});
