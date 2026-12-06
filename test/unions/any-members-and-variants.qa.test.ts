/**
 * Product-level checks of the correctness partition of tracker sweep 2, from the spec alone: a
 * union holding two `any` members tests, reads and changes a value in either (§8.3, §11.3, B122),
 * an `any(X)` pattern whose traits name a type parameter tests per instantiation (§11.3, B172), and
 * a `match` over an enum judges the variants each case leaves the same as before the one-matrix
 * pass (§11.4, P64). Each program is written for what the spec says, not for what the fix did.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, joinedCalls, runMain } from '../written-types.test-kit.ts';

const { nonExhaustiveMatch, unreachableCase, heldNoValue, decidedCondition } = checkerDiagnostics;

const traits = [
  'trait Show { fn show(self: Self) -> String }',
  'trait Debug { fn debug(self: Self) -> String }',
  'struct Counter { n: Int }',
  'struct OnlyShow { n: Int }',
  'struct Plain { n: Int }',
  'fn show(self: Counter) -> String: "s"',
  'fn debug(self: Counter) -> String: "d"',
  'fn show(self: OnlyShow) -> String: "s"',
];

describe('a union of two `any` members holding the same type (B122)', () => {
  const readAndChange = [
    ...traits,
    'fn bump(self: &Counter): self.n += 10',
    'fn run(given: any(Show) | any(Debug) | Int) -> String:',
    '  let v = given',
    '  if v is Counter:',
    '    v.n += 1',
    '    v.bump()',
    '  match v:',
    '    case Counter as c: `C${c.n}`',
    '    case Int as i: `I${i}`',
    '    case OnlyShow as o: `S${o.n}`',
    '    case _: "other"',
  ];

  it('matches, reads and changes it through either member, beside other members', async () => {
    expect(codesOf(...readAndChange)).toEqual([]);
    const calls = [
      'run(Counter{n: 1} as any(Show))',
      'run(Counter{n: 2} as any(Debug))',
      'run(OnlyShow{n: 3} as any(Show))',
      'run(4)',
    ];
    expect(await runMain('String', joinedCalls(calls), readAndChange)).toBe('C12|C13|S3|I4');
  });

  it('tests it in a tuple part and through `is not`', async () => {
    const declarations = [
      ...traits,
      'fn pair(p: (any(Show) | any(Debug), Int)) -> String:',
      '  match p:',
      '    case (Counter as c, k): `${c.n}+${k}`',
      '    case _: "x"',
      'fn isNot(v: any(Show) | any(Debug)) -> String:',
      '  if v is not Counter: return "not"',
      '  `yes${v.n}`',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'pair((Counter{n: 5} as any(Debug), 6))',
      'pair((OnlyShow{n: 5} as any(Show), 6))',
      'isNot(Counter{n: 7} as any(Debug))',
      'isNot(OnlyShow{n: 8} as any(Show))',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('5+6|x|yes7|not');
  });

  it('tests it beside a type parameter member', async () => {
    const declarations = [
      ...traits,
      'fn generic<T>(v: any(Show) | any(Debug) | T) -> String:',
      '  match v:',
      '    case Counter as c: `C${c.n}`',
      '    case _: "o"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'generic<Int>(Counter{n: 9} as any(Show))',
      'generic<Int>(Counter{n: 10} as any(Debug))',
      'generic<String>("s")',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('C9|C10|o');
  });

  it('rules out a type no member can hold, and decides a test of it', () => {
    const declarations = [
      ...traits,
      'fn both(v: any(Show) & any(Debug)) -> String:',
      '  match v:',
      '    case Counter: "c"',
      '    case OnlyShow: "os"',
      '    case Plain: "p"',
      '    case _: "o"',
      'fn either(v: any(Show) | any(Debug)) -> Bool: v is Plain',
    ];
    expect(codesOf(...declarations)).toEqual([
      heldNoValue.code,
      heldNoValue.code,
      decidedCondition.code,
    ]);
  });
});

describe('an `any(X)` pattern whose traits name a type parameter (B172)', () => {
  const takes = [
    'trait Takes<T> { fn take(self: Self, t: T) -> Int }',
    'fn take(self: Int, t: Int) -> Int: t',
    'fn take(self: String, t: String) -> Int: 7',
  ];

  it('reaches a concrete subject at the instantiations that make it meet, and covers nothing', async () => {
    const declarations = [
      ...takes,
      'fn kind<T>(x: Int | String, t: T) -> String:',
      '  match x:',
      '    case any(Takes<T>) as v: `t${v.take(t)}`',
      '    case _: "n"',
      'fn held<T>(x: Int) -> Bool: x is any(Takes<T>)',
      'fn only<T>(x: Int) -> Int:',
      '  match x:',
      '    case any(Takes<T>): 1',
    ];
    expect(codesOf(...declarations)).toEqual([nonExhaustiveMatch.code]);
    const calls = [
      'kind(1, 5)',
      'kind(1, "s")',
      'kind("a", "s")',
      'kind("a", 3)',
      'held<Int>(1)',
      'held<String>(1)',
    ];
    const fine = declarations.slice(0, -3);
    expect(await runMain('String', joinedCalls(calls), fine)).toBe('t5|n|t7|n|true|false');
  });

  it('still rules out a case no instantiation can make a subject meet', () => {
    const declarations = [
      ...takes,
      'fn f(x: Int) -> Int:',
      '  match x:',
      '    case any(Takes<String>): 1',
      '    case _: 2',
    ];
    expect(codesOf(...declarations)).toEqual([heldNoValue.code]);
  });
});

describe('a match over an enum judges what each case leaves (P64)', () => {
  const enumD = [
    'enum D:',
    '  A(by: String)',
    '  R(by: String, reason: String)',
    '  E',
    '  Q(n: Int)',
  ];
  const codes = (...lines: readonly string[]) => codesOf(...enumD, ...lines);

  it('is exhaustive when every variant is taken, one by one, in alternatives or by a binder', () => {
    expect(
      codes(
        'fn a(d: D) -> Int:',
        '  match d:',
        '    case A(_): 1',
        '    case R(_, _): 2',
        '    case E: 3',
        '    case Q(_): 4',
        'fn b(d: D) -> Int:',
        '  match d:',
        '    case A(_) | E: 1',
        '    case R(_, _) | Q(_): 2',
        'fn c(d: D) -> Int:',
        '  match d:',
        '    case A(_): 1',
        '    case E: 2',
        '    case other:',
        '      match other:',
        '        case R(_, _): 3',
        '        case Q(_): 4',
      ),
    ).toEqual([]);
  });

  it('reports a variant no unguarded case takes whole', () => {
    expect(
      codes('fn f(d: D) -> Int:', '  match d:', '    case A(_): 1', '    case Q(0): 2'),
    ).toEqual([nonExhaustiveMatch.code]);
    expect(
      codes(
        'fn f(d: D) -> Int:',
        '  match d:',
        '    case A(by) if by == "x": 1',
        '    case A(_): 2',
        '    case R(_, _): 3',
        '    case E: 4',
        '    case Q(n) if n > 0: 5',
      ),
    ).toEqual([nonExhaustiveMatch.code]);
    expect(
      codes(
        'fn f(p: (D, Bool)) -> Int:',
        '  match p:',
        '    case (A(_), _): 1',
        '    case (E, true): 2',
        '    case (R(_, _), _): 3',
        '    case (Q(_), _): 4',
      ),
    ).toEqual([nonExhaustiveMatch.code]);
  });

  it('warns of a case the earlier ones took, and one a test already ruled out', () => {
    expect(
      codes(
        'fn f(d: D) -> Int:',
        '  match d:',
        '    case A(_): 1',
        '    case A("x"): 9',
        '    case R(_, _) | E | Q(_): 2',
      ),
    ).toEqual([unreachableCase.code]);
    const afterTest = (cases: readonly string[]) =>
      codes('fn f(d: D) -> Int:', '  if d is not A(_):', '    match d:', ...cases, '  else: 0');
    expect(afterTest(['      case R(_, _): 1', '      case E: 2', '      case Q(_): 3'])).toEqual(
      [],
    );
    expect(
      afterTest([
        '      case R(_, _): 1',
        '      case E: 2',
        '      case Q(_): 3',
        '      case A(_): 4',
      ]),
    ).toEqual([heldNoValue.code]);
    expect(afterTest(['      case R(_, _): 1', '      case E: 2'])).toEqual([
      nonExhaustiveMatch.code,
    ]);
  });

  it('covers a large enum case by case (80 variants; ~10 s of CPU before one pass per match)', () => {
    const variants = Array.from({ length: 80 }, (_, i) => `  V${i}(v: Int)`);
    const cases = Array.from({ length: 80 }, (_, i) => `    case V${i}(x): x`);
    const found = codesOf('enum Big:', ...variants, 'fn f(b: Big) -> Int:', '  match b:', ...cases);
    expect(found).toEqual([]);
  });
});
