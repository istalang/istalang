/**
 * An instantiation fitting again what its generic code puts into `any` types (any-entries.ts,
 * §8.3): a union meeting a trait only through a function of its own is refused where it would carry
 * a member that meets none into an `any` type, directly or through a generic callee; one whose
 * members each meet it, and generic code that only bounds by the trait, are not.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { memberOutsideAny } = checkerDiagnostics;

/** A trait `T?` meets through a function of its own, which `None` meets none of. */
const described = [
  'trait Describe { fn describe(self: Self) -> String }',
  'fn describe<T>(self: T?) -> String: "maybe"',
  'fn describe(self: Int) -> String: "int"',
  'fn wrap<T: Describe>(x: T) -> any(Describe): x',
  'fn outer<U: Describe>(x: U) -> any(Describe): wrap(x)',
  'fn named<T: Describe>(x: T) -> String: x.describe()',
];

/** The codes reported for `body`, a function taking `v`, after `described`. */
function codesFor(parameter: string, body: string): readonly number[] {
  return reported([...described, `fn use(v: ${parameter}) -> Unit:`, `  _ = ${body}`].join('\n'))
    .codes;
}

describe('an entry into an `any` type, at an instantiation', () => {
  it('refuses a union whose member meets the traits only through the union', () => {
    expect(codesFor('Int?', 'wrap(v)')).toEqual([memberOutsideAny.code]);
  });

  it('refuses it through a generic callee, where the outer call instantiates it', () => {
    expect(codesFor('Int?', 'outer(v)')).toEqual([memberOutsideAny.code]);
  });

  it('takes a type each of whose members meets the traits itself', () => {
    expect(codesFor('Int', 'wrap(v)')).toEqual([]);
  });

  it('takes the union where the generic code only bounds by the trait', () => {
    expect(codesFor('Int?', 'named(v)')).toEqual([]);
  });

  it.each([
    ['direct', 'x'],
    ['through a generic callee', 'wrap(x)'],
  ])('refuses it through mutually recursive generics, the entry %s', (_case, entry) => {
    const program = [
      ...described,
      'fn ping<T: Describe>(x: T, n: Int) -> any(Describe): pong(x, n)',
      `fn pong<T: Describe>(x: T, n: Int) -> any(Describe):\n  if n > 0:\n    return ping(x, n - 1)\n  ${entry}`,
      'fn use(v: Int?) -> Unit:\n  _ = pong(v, 1)',
    ];
    expect(reported(program.join('\n')).codes).toEqual([memberOutsideAny.code]);
  });
});
