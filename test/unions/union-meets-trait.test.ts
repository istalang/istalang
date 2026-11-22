/**
 * A union meeting a trait (§8.2, §8.3): its own function where one is declared for it, else each
 * member's; and a member with no function of its own meets the trait through the one union function
 * covering it. A value inside an `any` type is held as its own member type, wherever it came from,
 * so `==`, keys and type tests see one value, and a call through the `any` type runs the member's
 * function, a statically chosen call the union's.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../src/stdlib/prelude/prelude.test-kit.ts';
import { codesOf } from '../written-types.test-kit.ts';

const trait = 'trait Describe { fn describe(self: Self) -> String }';
const describes = [
  trait,
  'fn describe(self: Int) -> String: "int"',
  'fn describe(self: String) -> String: "str"',
];
const optionalDescribes = [...describes, 'fn describe(self: Int?) -> String: "maybe"'];

describe('a union with its own function', () => {
  const shown = 'fn shown(m: Int?) -> String:\n  const d: any(Describe) = m\n  d.describe()';

  it("converts member by member, a member with no function of its own running the union's", async () => {
    const declarations = [...optionalDescribes, shown].join('\n');
    expect(await mainGives('String', 'shown(5) + shown(none)', declarations)).toBe('intmaybe');
  });

  it('runs its own function on a call chosen statically', async () => {
    const direct = 'fn direct(m: Int?) -> String: m.describe()';
    const declarations = [...optionalDescribes, direct].join('\n');
    expect(await mainGives('String', 'direct(5) + direct(none)', declarations)).toBe('maybemaybe');
  });

  it('converts so in a generic body and at its instance alike', async () => {
    const generic =
      'fn g<A is Describe>(x: A) -> String:\n  const d: any(Describe) = x\n  d.describe()';
    const declarations = [...optionalDescribes, generic].join('\n');
    expect(await mainGives('String', 'g<Int?>(5) + g<Int>(5)', declarations)).toBe('intint');
  });

  it('is found again by a type test through the any', async () => {
    const tested = [
      'fn tested(m: Int?) -> String:',
      '  const d: any(Describe) = m',
      '  match d:',
      '    case Int: "int"',
      '    case None: "none"',
      '    case _: "other"',
    ].join('\n');
    const declarations = [...optionalDescribes, tested].join('\n');
    expect(await mainGives('String', 'tested(5) + tested(none)', declarations)).toBe('intnone');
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

  it('compares as the member it holds, wherever it came from', async () => {
    const compared = [
      'fn compared(m: Int?, i: Int) -> Bool:',
      '  const a: any(Describe) = m',
      '  const b: any(Describe) = i',
      '  a == b',
    ].join('\n');
    const declarations = [...optionalDescribes, compared].join('\n');
    expect(await mainGives('Bool', 'compared(5, 5)', declarations)).toBe(true);
  });

  it('keys a map as the member it holds, wherever it came from', async () => {
    const keyed = [
      'fn keyed(m: Int?, i: Int) -> Int:',
      '  const a: any(Describe) = m',
      '  const b: any(Describe) = i',
      '  let counts: Map<any(Describe), Int> = [:]',
      '  counts[a] = 1',
      '  counts[b] = 2',
      '  counts.size()',
    ].join('\n');
    const declarations = [...optionalDescribes, keyed].join('\n');
    expect(await mainGives('Int', 'keyed(5, 5)', declarations)).toBe(1);
  });
});

describe('a member with no function of its own', () => {
  const onlyOptional = [trait, 'fn describe(self: Int?) -> String: "maybe"'];

  it('meets the trait through the union function covering it', async () => {
    const shown = 'fn shown(d: any(Describe)) -> String: d.describe()';
    const declarations = [...onlyOptional, shown].join('\n');
    expect(await mainGives('String', 'shown(5) + shown(none)', declarations)).toBe('maybemaybe');
  });

  it('meets a bound through it', async () => {
    const bounded = 'fn bounded<T is Describe>(x: T) -> String: x.describe()';
    const declarations = [...onlyOptional, bounded].join('\n');
    expect(await mainGives('String', 'bounded(none) + bounded(5)', declarations)).toBe(
      'maybemaybe',
    );
  });

  it('is a member of an any part of a meet', async () => {
    const meet = 'fn h<A is Describe, B is Describe>(x: A & B) -> String: x.describe()';
    const declarations = [...optionalDescribes, meet].join('\n');
    expect(await mainGives('String', 'h<any(Describe), Int?>(none)', declarations)).toBe('maybe');
  });

  it('is reached by a case testing for it through the any', async () => {
    const tested = [
      'fn tested(d: any(Describe)) -> Int:',
      '  match d:',
      '    case None: 0',
      '    case _: 1',
    ].join('\n');
    const declarations = [...optionalDescribes, tested].join('\n');
    expect(await mainGives('Int', 'tested(none) + tested(5) * 10', declarations)).toBe(10);
  });

  it('refuses two union functions of one trait covering it, at the declaration', () => {
    const overlapping = [
      trait,
      'fn describe(self: Int?) -> String: "a"',
      'fn describe(self: String?) -> String: "b"',
    ];
    expect(codesOf(...overlapping)).toEqual([5141]);
  });

  it('lets two union functions of one trait share a member with a function of its own', () => {
    const sharing = [
      ...describes,
      'fn describe(self: None) -> String: "none"',
      'fn describe(self: Int?) -> String: "a"',
      'fn describe(self: String?) -> String: "b"',
    ];
    expect(codesOf(...sharing)).toEqual([]);
  });

  it("meets the trait through a union holding a struct key's base", async () => {
    const keyed = [
      trait,
      'fn describe(self: String | Int) -> String: "union"',
      'fn bounded<T is Describe>(x: T) -> String: x.describe()',
      'fn keyed<S is struct { a: Int }>(k: keyof S) -> String: bounded(k)',
    ].join('\n');
    expect(await mainGives('String', 'keyed<struct { a: Int }>("a")', keyed)).toBe('union');
  });

  it('meets the trait through the narrower of two unions, one holding the other', async () => {
    const nested = [
      trait,
      'fn describe(self: Int?) -> String: "small"',
      'fn describe(self: Int | String | None) -> String: "big"',
      'fn shown(d: any(Describe)) -> String: d.describe()',
    ].join('\n');
    expect(await mainGives('String', 'shown(5) + shown(none) + shown("s")', nested)).toBe(
      'smallsmallbig',
    );
  });

  it('meets the trait through a recursive union holding it (§4.6)', async () => {
    const recursive = [trait, 'type J = Int | Array<J>', 'fn describe(self: J) -> String: "j"'];
    const shown = 'fn shown(d: any(Describe)) -> String: d.describe()';
    expect(await mainGives('String', 'shown(5)', [...recursive, shown].join('\n'))).toBe('j');
  });

  it('refuses two recursive unions of one trait covering it', () => {
    const overlapping = [
      trait,
      'type J = Int | Array<J>',
      'type K = Int | Map<String, K>',
      'fn describe(self: J) -> String: "j"',
      'fn describe(self: K) -> String: "k"',
    ];
    expect(codesOf(...overlapping)).toEqual([5141]);
  });

  it('meets nothing through it where the requirement takes Self past the receiver', () => {
    const same = [
      'trait Same { fn same(self: Self, other: Self) -> Bool }',
      'fn same(self: Int?, other: Int?) -> Bool: true',
      'fn bounded<T is Same>(x: T) -> Bool: x.same(x)',
      'fn called() -> Bool: bounded(none)',
    ];
    expect(codesOf(...same)).toEqual([5101]);
  });

  // `none` instantiates no `T` of `T?`, so a union naming a type parameter covers no member. The
  // refusal reads as the witness's inference failure for now (B181).
  it('meets nothing through a union naming a type parameter', () => {
    const generic = [trait, 'fn describe<T>(self: T?) -> String: "t"'];
    const converted = 'fn converted() -> any(Describe): none';
    expect(codesOf(...generic, converted)).toEqual([5100]);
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
