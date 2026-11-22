/**
 * One rule for a union meeting a trait (§8.2, §8.3), for conformance and conversion into `any`
 * alike: its own function where one is declared for it, else each member's. `Int?` with
 * `describe(self: Int?)` meets `Describe` whole, so it converts into `any(Describe)`, `none`
 * included, and the `any` value runs that function.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

const describes = [
  'trait Describe { fn describe(self: Self) -> String }',
  'fn describe(self: Int) -> String: "int"',
  'fn describe(self: String) -> String: "str"',
];
const optionalDescribes = [...describes, 'fn describe(self: Int?) -> String: "maybe"'];

describe('a union with its own function', () => {
  const shown = 'fn shown(m: Int?) -> String:\n  const d: any(Describe) = m\n  d.describe()';

  it('converts into an any of the trait, none included', async () => {
    const declarations = [...optionalDescribes, shown].join('\n');
    expect(await mainGives('String', 'shown(5) + shown(none)', declarations)).toBe('maybemaybe');
  });

  it('converts so in a generic body and at its instance alike', async () => {
    const generic =
      'fn g<A is Describe>(x: A) -> String:\n  const d: any(Describe) = x\n  d.describe()';
    const declarations = [...optionalDescribes, generic].join('\n');
    expect(await mainGives('String', 'g<Int?>(5) + g<Int>(5)', declarations)).toBe('maybeint');
  });

  // Membership in an `any` type is decided member by member (proposal 21, Rule 1): `None` alone
  // meets no `Describe`, so the meet is `Int`; converting is not membership.
  it('is no member of an any part of a meet, which keeps only the members meeting it', () => {
    const meet = 'fn h<A is Describe, B is Describe>(x: A & B) -> String: x.describe()';
    expect(
      codesOf(...optionalDescribes, meet, 'fn main() -> String: h<any(Describe), Int?>(none)'),
    ).toEqual([5001]);
  });

  it('is found again by a type test through the any', async () => {
    const tested = [
      'fn tested(m: Int?) -> String:',
      '  const d: any(Describe) = m',
      '  match d:',
      '    case Int: "int"',
      '    case _: "other"',
    ].join('\n');
    const declarations = [...optionalDescribes, tested].join('\n');
    expect(await mainGives('String', 'tested(5) + tested(none)', declarations)).toBe('intother');
  });

  it('binds the member a type test finds through the any', async () => {
    const bound = [
      'fn bound(m: Int?) -> String:',
      '  const d: any(Describe) = m',
      '  match d:',
      '    case Int as n: `${n + 1}`',
      '    case _: "other"',
    ].join('\n');
    const declarations = [...optionalDescribes, bound].join('\n');
    expect(await mainGives('String', 'bound(5) + bound(none)', declarations)).toBe('6other');
  });

  // As in a meet: `None` alone meets no `Describe`, so no `none` is a member of the `any` type,
  // whatever entered it whole.
  it('reaches no case testing for none through the any', () => {
    const tested =
      'fn tested(d: any(Describe)) -> Int:\n  match d:\n    case None: 0\n    case _: 1';
    expect(codesOf(...optionalDescribes, tested)).toEqual([5422]);
  });

  it('converts member by member into an optional any first (§4.2)', async () => {
    const optional = [
      'fn optional(m: Int?) -> String:',
      '  const u: any(Describe)? = m',
      '  match u:',
      '    case None: "none"',
      '    case _: u?.describe() ?? "unreached"',
    ].join('\n');
    const declarations = [...optionalDescribes, optional].join('\n');
    expect(await mainGives('String', 'optional(5) + optional(none)', declarations)).toBe('intnone');
  });

  // B175: `==` reads a union held whole as the type it entered as, for now.
  it('compares as the type it entered as', async () => {
    const compared = [
      'fn compared(m: Int?, i: Int) -> Bool:',
      '  const a: any(Describe) = m',
      '  const b: any(Describe) = i',
      '  a == b',
    ].join('\n');
    const declarations = [...optionalDescribes, compared].join('\n');
    expect(await mainGives('Bool', 'compared(5, 5)', declarations)).toBe(false);
  });
});

describe('a union without its own function', () => {
  it('converts as whichever member it is', async () => {
    const shown =
      'fn shown(m: Int | String) -> String:\n  const d: any(Describe) = m\n  d.describe()';
    const declarations = [...describes, shown].join('\n');
    expect(await mainGives('String', 'shown(5) + shown("s")', declarations)).toBe('intstr');
  });

  it('refuses a member meeting no function', () => {
    const shown = 'fn shown(m: Int?) -> String:\n  const d: any(Describe) = m\n  d.describe()';
    expect(codesOf(...describes, shown)).toEqual([5101]);
  });
});
