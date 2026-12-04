/**
 * Specificity over conditions (P22 Rule 3, Overloads): `within` bounds rank by implication, so
 * `f<T: Int>` beats `f<T: Int?>`, and bounds whose meet is `Never` choose by the argument.
 */

import { describe, expect, it } from 'vitest';
import { reportedCodes } from '../../../check.test-kit.ts';

/** The codes reported where `call`'s result is read as `chosen`, the overloads declared first. */
function codesOf(overloads: readonly string[], call: string, chosen: string): readonly number[] {
  return reportedCodes(`${overloads.join('\n')}\nfn main() -> ${chosen}: ${call}\n`);
}

describe('specificity over within bounds', () => {
  it('ranks by implication', () => {
    const overloads = [
      'fn f<T: Int>(a: T) -> String: "narrow"',
      'fn f<T: Int?>(a: T) -> Bool: true',
    ];
    expect(codesOf(overloads, 'f(1)', 'String')).toEqual([]);
    expect(codesOf(overloads, 'f(none)', 'Bool')).toEqual([]);
  });

  it('chooses by the argument where the bounds share no type', () => {
    const overloads = [
      'fn f<T: Int>(a: T) -> String: "int"',
      'fn f<T: String>(a: T) -> Bool: true',
    ];
    expect(codesOf(overloads, 'f(1)', 'String')).toEqual([]);
    expect(codesOf(overloads, 'f("a")', 'Bool')).toEqual([]);
  });
});
