/**
 * Optional operators on a value that never holds `none` do nothing and are warned of (5406,
 * proposal 19 Rule 4); on one that may, as a type parameter, they work silently. Every type an
 * instance gives the operand runs alike.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../stdlib/prelude/prelude.test-kit.ts';
import { heldDeclaration } from '../../../../compile.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';

const redundant = 5406;
const forceUnwrap = 5411;
const typeMismatch = 5001;
const receiverNotPlace = 5210;

describe('a value never none', () => {
  it.each([
    ['??', 'fn f(x: Int) -> Int: x ?? 0'],
    ['?.', 'fn plus(self: Int, n: Int) -> Int: self + n\nfn f(x: Int) -> Int?: x?.plus(1)'],
    ['? on a plain function result', 'fn f(x: Int) -> Int: x?'],
    ['? inside an optional function', 'fn f(x: Int) -> Int?: x?'],
    ['! alone, not as a panic', 'fn f(x: Int) -> Int: x!'],
    ['a boxed value that excludes none', 'type P = any(Sendable) - None\nfn f(x: P) -> P: x ?? 1'],
    ['a literal operand', 'fn f() -> Int: 5 ?? 0'],
    ['?. reading an index', 'fn f(x: Array<Int>) -> Int?: x?.[0]'],
    ['?. calling a function value', 'fn g(n: Int) -> Int: n\nfn f() -> Int?: g?.(1)'],
    [
      '?-> reading a shared struct',
      'shared struct S { count: Int }\nfn f(s: S) -> Int?: s?->count',
    ],
    ['a union without none', 'fn f(x: Int | String) -> Int | String: x ?? 1'],
    ['the right of a chain, read present', 'fn f(a: Int?, b: Int, c: Int) -> Int: a ?? b ?? c'],
  ])('warns once of %s', (_case, source) => {
    expect(reported(source).codes).toEqual([redundant]);
  });

  it("keeps a chain's value optional, as Kotlin, Swift and TypeScript do", () => {
    const source = 'fn plus(self: Int, n: Int) -> Int: self + n\nfn f(x: Int) -> Int: x?.plus(1)';
    expect(reported(source).codes).toEqual([redundant, typeMismatch]);
  });

  it('flattens an optional the chain reads, never nesting it', () => {
    const source = 'struct Box { zip: Int? }\nfn f(x: Box) -> Int?: x?.zip';
    expect(reported(source).codes).toEqual([redundant]);
  });

  it('reads a copy, so no method taking &self is called through it', () => {
    const source = [
      'struct Box { n: Int }',
      'fn reset(self: &Box): self.n = 0',
      'fn f(x: Box): x?.reset()',
    ].join('\n');
    expect(reported(source).codes).toEqual([receiverNotPlace, redundant]);
  });
});

describe('a value that may be none', () => {
  it.each([
    ['an optional', 'fn f(x: Int?) -> Int: x ?? 0'],
    ['None', 'fn f(x: None) -> Int: x ?? 0'],
    ['a union holding None', 'fn f(x: Int | String | None) -> Int | String: x ?? 0'],
    ['an any type taking none', 'fn f(x: any(Sendable)) -> any(Sendable): x ?? 0'],
    ['a type parameter', 'fn choose<T>(x: T, y: T) -> T: x ?? y'],
    ['a type parameter, propagated', 'fn f<T>(x: T) -> T?: x?'],
    ['None', 'fn f(x: None) -> Int?: x?'],
    ['an optional of a type parameter', 'fn f<T>(x: T?, y: T?) -> T?: x ?? y'],
    ['a chain of optionals', 'fn f(a: Int?, b: Int?, c: Int) -> Int: a ?? b ?? c'],
    ['a nested optional', 'fn f(x: Int??) -> Int?: x ?? 0'],
    [
      'a type parameter through a chain',
      'fn f<T>(x: T) -> T?: x?.id()\nfn id<T>(self: T) -> T: self',
    ],
  ])('is not warned of: %s', (_case, source) => {
    expect(reported(source).codes).toEqual([]);
  });

  it("still warns of '!', which may panic", () => {
    expect(reported('fn f(x: Int?) -> Int: x!').codes).toEqual([forceUnwrap]);
    expect(reported('fn f<T>(x: T) -> T: x!').codes).toEqual([forceUnwrap]);
  });
});

describe('running a redundant operator', () => {
  it('gives the value, never evaluating the fallback', async () => {
    const declarations = ['fn loud(count: &Int) -> Int:', '  count += 1', '  -1'].join('\n');
    const body = ['let count = 0', 'const five = 5', '[five ?? loud(&count), five!, count]'];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([5, 5, 0]);
  });

  it("gives the value through '?' without leaving the function", async () => {
    const declarations = 'fn kept(x: Int) -> Int: x? + 1';
    expect(await mainGives('Int', 'kept(4)', declarations)).toBe(5);
  });

  it('keeps a chain optional, its arguments evaluated once', async () => {
    const declarations = [
      'fn plus(self: Int, n: Int) -> Int: self + n',
      'fn tick(count: &Int) -> Int:',
      '  count += 1',
      '  count',
    ].join('\n');
    const body = [
      'let count = 0',
      'const three = 3',
      'const chained: Int? = three?.plus(tick(&count))',
      '[chained ?? -1, count]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([4, 1]);
  });
});

describe('an operator on a type parameter', () => {
  it('runs as each instance makes it, optional or not', async () => {
    const declarations = [
      'fn choose<T>(x: T, y: T) -> T: x ?? y',
      'fn lifted<T>(x: T) -> T?: x?',
    ].join('\n');
    const body = [
      'const absent: Int? = none',
      '[choose<Int>(3, 5), choose<Int?>(absent, 5) ?? -1, choose<Int?>(2, 5) ?? -1,',
      ' lifted<Int>(7) ?? -1, lifted<Int?>(absent) ?? -1]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([3, 5, 2, 7, -1]);
  });
});

describe('a proof past its budget', () => {
  it('never warns: a union of more literals than a question may read', () => {
    const literals = Array.from({ length: 4100 }, (_, at) => String(at)).join(' | ');
    expect(reported(`type Big = ${literals}\nfn f(x: Big) -> Big: x ?? 0`).codes).toEqual([]);
  });
});

describe('running a redundant chain', () => {
  const declarations = [
    'struct Tagged { tags: Array<Int> }',
    'fn plus(self: Int, n: Int) -> Int: self + n',
    'fn tick(count: &Int) -> Int:',
    '  count += 1',
    '  count',
    heldDeclaration,
  ].join('\n');

  it('reads a copy: the chain keeps its value when its source changes', async () => {
    const body = [
      'let source = Tagged{tags: [1]}',
      'const copied: Array<Int>? = source?.tags',
      'source.tags.push(2)',
      '[(copied ?? []).length(), source.tags.length()]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([1, 2]);
  });

  it('gives a copy through `?` and `!` too', async () => {
    const body = [
      'let source = [1]',
      'const viaQuestion = source?',
      'const viaBang = source!',
      'source.push(2)',
      '[viaQuestion.length(), viaBang.length(), source.length()]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), '')).toEqual([1, 1, 2]);
  });

  it('evaluates the operand once, whatever the operator', async () => {
    const body = [
      'let count = 0',
      'const coalesced = tick(&count) ?? tick(&count)',
      'const propagated = tick(&count)?',
      'const forced = tick(&count)!',
      'const chained: Int? = tick(&count)?.plus(10)',
      '[coalesced, propagated, forced, chained ?? -1, count]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([1, 2, 3, 14, 4]);
  });

  it('skips the arguments where the chain reads none', async () => {
    const body = [
      'let count = 0',
      'const absent = held<Int?>(none)',
      '[absent?.plus(tick(&count)) ?? -1, count]',
    ];
    expect(await mainGives('Array<Int>', body.join('\n'), declarations)).toEqual([-1, 0]);
  });
});

describe('postfix ? beside a redundant one', () => {
  const declarations = 'fn bumped(r: Result<Int, String>) -> Result<Int, String>: Ok(r? + 1)';
  const outcome = [
    'match bumped(given):',
    '  case Ok(value): `ok ${value}`',
    '  case Err(reason): `err ${reason}`',
  ];

  it('still propagates the error of a Result', async () => {
    const body = ['const given: Result<Int, String> = Err("boom")', ...outcome];
    expect(await mainGives('String', body.join('\n'), declarations)).toBe('err boom');
  });

  it('still gives the value of an Ok', async () => {
    const body = ['const given: Result<Int, String> = Ok(4)', ...outcome];
    expect(await mainGives('String', body.join('\n'), declarations)).toBe('ok 5');
  });

  it('propagates none only into an optional result', async () => {
    const declared = 'fn bumped(x: Int?) -> Int?:\n  const inner = x?\n  inner + 1';
    const body = ['const absent: Int? = none', '[bumped(absent) ?? -9, bumped(4) ?? -9]'];
    expect(await mainGives('Array<Int>', body.join('\n'), declared)).toEqual([-9, 5]);
    expect(reported('fn f(x: Int?) -> Int: x? + 1').codes).toEqual([5437]);
  });
});

describe('an operator on a type an instance fixes', () => {
  it('runs `??` on None and on a nested optional', async () => {
    const declarations = 'fn choose<T>(x: T, y: T) -> T: x ?? y';
    const plain = [
      'const absent: Int?? = none',
      'const kept = choose<Int??>(absent, 3)',
      'kept ?? 0 ?? 0',
    ];
    expect(await mainGives('Int', plain.join('\n'), declarations)).toBe(3);
    expect(await mainGives('Bool', 'choose<None>(none, none) == none', declarations)).toBe(true);
  });

  it('takes `??` of a boxed value as its right side only where it holds none', async () => {
    const body = (initial: string) => [
      `const boxed: any(Sendable) = ${initial}`,
      'const read = boxed ?? 5',
      'match read:',
      '  case Int as n: n',
      '  case _: -1',
    ];
    expect(await mainGives('Int', body('none').join('\n'))).toBe(5);
    expect(await mainGives('Int', body('4').join('\n'))).toBe(4);
  });
});
