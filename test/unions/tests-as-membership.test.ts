/**
 * Proposal 21's pattern rows (phase 6): a test is membership (Rule 9), what a case selects is the
 * meet of its subject with what the pattern covers and what remains the difference (Rule 14.4),
 * `Bool` is `true | false` (Rule 7), an empty variant needs no case (Rule 8), an `any` type is
 * covered only by `_` (Rule 13), and a type `match` binds a variable to one type (Rule 14.5). A case
 * that can't run is reported once, by its one owner (design 7): 5422 against the subject, 5401
 * against the earlier cases, 5421 for a condition.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { decidedValuesOf, reported } from '../../src/compiler/checker/check.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { reportedOnce } from '../../src/foundation/diagnostics/diagnostic.test-kit.ts';
import type { Diagnostic } from '../../src/foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../src/foundation/text/span.ts';
import { codesOf, hoverCodeAt, joinedCalls, runMain } from '../written-types.test-kit.ts';

const { decidedCondition, unreachableCase, heldNoValue } = checkerDiagnostics;

/** The hover of the binder `name` a case of `match x` binds, after `cases` on `x: type`. */
function binderOf(
  type: string,
  cases: readonly string[],
  name: string,
  generics = '',
): readonly string[] {
  return (
    hoverCodeAt(
      `fn f${generics}(x: ${type}) -> Unit:`,
      '  match x:',
      ...cases.map((each) => `    ${each}: ()`),
      `    case ‸${name}: ()`,
    ) ?? []
  );
}

/** What checking `lines` as `main.ista` reports, every diagnostic whole. */
function diagnosticsOf(...lines: readonly string[]): readonly Diagnostic<Span, string>[] {
  return diagnosedAt(stdProgramOf({ 'main.ista': lines.join('\n') }), 'main.ista').diagnostics;
}

/** Whether each 5421 `lines` reports says "always true" (`true`) or "always false" (`false`). */
function decidedOf(...lines: readonly string[]): readonly (boolean | undefined)[] {
  return decidedValuesOf(diagnosticsOf(...lines));
}

describe('exhaustiveness splits a type as the algebra does', () => {
  it('needs no case for a variant whose payload is empty (Rule 8)', async () => {
    expect(
      codesOf(
        'enum Res<T, E> { Ok(value: T), Err(error: E) }',
        'fn f(r: Res<Int, Never>) -> Int:',
        '  match r:',
        '    case Ok(v): v',
      ),
    ).toEqual([]);
    const declarations = ['fn f(r: Result<Int, Never>) -> Int:', '  match r:', '    case Ok(v): v'];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Int', 'f(Ok(4))', declarations)).toBe(4);
  });

  it('covers an any type only by a case taking anything (Rule 13)', () => {
    const shapes = [
      'trait Shape:',
      '  fn area(self: Self) -> Int',
      'struct Circle { r: Int }',
      'struct Square { s: Int }',
      'fn area(self: Circle) -> Int: self.r',
      'fn area(self: Square) -> Int: self.s',
    ];
    const byEachShape = (subject: string) => [
      ...shapes,
      'type AnyShape = Circle | Square',
      `fn f(x: ${subject}) -> Int:`,
      '  match x:',
      '    case Circle: 1',
      '    case Square: 2',
    ];
    expect(diagnosticsOf(...byEachShape('any(Shape)')).map(({ message }) => message)).toEqual([
      "This 'match' doesn't handle _; add a case, or end with 'case _'.",
    ]);
    expect(codesOf(...byEachShape('AnyShape'))).toEqual([]);
  });

  it('names a value of an open type the cases leave, as the algebra samples it', () => {
    const missing = (type: string, cases: readonly string[]) =>
      diagnosticsOf(
        `fn f(x: ${type}) -> Int:`,
        '  match x:',
        ...cases.map((each) => `    ${each}: 1`),
      ).map(({ message }) => message);
    expect(missing('Int', ['case 0', 'case 1'])).toEqual([
      "This 'match' doesn't handle 2; add a case, or end with 'case _'.",
    ]);
    expect(missing('(String, Bool)', ['case ("", true)', 'case (_, false)'])).toEqual([
      `This 'match' doesn't handle ("a", true); add a case, or end with 'case _'.`,
    ]);
    expect(missing('Int - 0', ['case 1'])).toEqual([
      "This 'match' doesn't handle 2; add a case, or end with 'case _'.",
    ]);
  });
});

describe('what a case leaves of its subject is the difference (Rule 14.4)', () => {
  it.each([
    ['Bool', ['case true'], 'false', ''],
    ['Int | String', ['case 1'], 'Int - 1 | String', ''],
    ['any(Stringable)', ['case Int'], 'any(Stringable) - Int', ''],
    ['Int?', ['case None'], 'Int', ''],
    ['T?', ['case None'], 'T - None', '<T>'],
    ['Result<Int, String> | Int', ['case Ok(_)', 'case Err(_)'], 'Int', ''],
    ['Int | String', ['case 1 if true'], 'Int | String', ''],
  ])('leaves of %s after %j: %s', (type, cases, left, generics) => {
    expect(binderOf(type, cases, 'v', generics)).toEqual([`(variable) v: ${left}`]);
  });

  it('runs a binder narrowed to a member and a literal left of a Bool', async () => {
    const declarations = [
      'fn f(x: Bool | Int) -> String:',
      '  match x:',
      '    case true: "t"',
      '    case v: `${v}`',
    ];
    expect(await runMain('String', 'f(true) + f(false) + f(3)', declarations)).toBe('tfalse3');
  });

  it('passes the rest of an any type where the any type is expected, and runs', async () => {
    const declarations = [
      'fn show(x: any(Stringable)) -> String: `${x}`',
      'fn f(x: any(Stringable)) -> String:',
      '  match x:',
      '    case Int: "int"',
      '    case rest: show(rest)',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('String', 'f(1) + f("s") + f(true)', declarations)).toBe('intstrue');
  });

  it('selects a type inside the rest of an any type, as inside the any type', async () => {
    const declarations = [
      'fn f(x: any(Stringable)) -> String:',
      '  match x:',
      '    case Int: "int"',
      '    case rest:',
      '      match rest:',
      '        case String as s: s',
      '        case _: "other"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('String', 'f(1) + f("s") + f(true)', declarations)).toBe('intsother');
  });
});

describe('a test is membership (Rule 9)', () => {
  it('is always true for a literal tested against its base, and selects it in a union (B136)', async () => {
    expect(decidedOf('fn f(x: "a") -> Bool: x is String')).toEqual([true]);
    const declarations = ['fn f(x: "a" | Int) -> Bool: x is String'];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Array<Bool>', '[f("a"), f(1)]', declarations)).toEqual([true, false]);
  });

  it('is always true for a Bool tested against both its literals (Rule 7)', () => {
    expect(decidedOf('fn f(b: Bool) -> Bool: b is true | false')).toEqual([true]);
  });

  it('never sees a one-element tuple as its element (B131)', async () => {
    expect(decidedOf('fn f(x: (None,)) -> Bool: x is none')).toEqual([false]);
    expect(decidedOf('fn f(x: (None,)) -> Bool: x == none')).toEqual([false]);
    const declarations = [
      'fn isNone(x: (None,)) -> Bool: x is none',
      'fn equalsNone(x: (None,)) -> Bool: x == none',
      'fn matched(x: (None,)?) -> String:',
      '  match x:',
      '    case none: "none"',
      '    case _: "tuple"',
      'fn generic<T>(t: T) -> Bool: t == none',
    ];
    expect(
      await runMain(
        'String',
        '`${isNone((none,))} ${equalsNone((none,))} ${matched((none,))} ${matched(none)} ${generic((none,))}`',
        declarations,
      ),
    ).toBe('false false tuple none false');
  });

  it('selects the literals a range holds, each (B130)', async () => {
    const declarations = [
      'fn f(x: 1 | 2 | 3) -> Int:',
      '  match x:',
      '    case 1..=3: 1',
      'fn g(x: 1 | 2) -> Int:',
      '  match x:',
      '    case 0..9: 1',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Int', 'f(1) + f(2) + f(3) + g(2)', declarations)).toBe(4);
  });

  it('finds a type in every `any` member that may hold it, and reads and changes it there (B122)', async () => {
    const declarations = [
      'trait Show { fn show(self: Self) -> String }',
      'trait Debug { fn debug(self: Self) -> String }',
      'struct Counter { n: Int }',
      'fn show(self: Counter) -> String: "s"',
      'fn debug(self: Counter) -> String: "d"',
      'fn kind(v: any(Show) | any(Debug)) -> String:',
      '  match v:',
      '    case Counter as c: `${c.n}`',
      '    case _: "other"',
      'fn read(v: any(Show) | any(Debug)) -> String: if v is Counter: `${v.n}` else: "no"',
      'fn bump(self: &Counter): self.n += 10',
      'fn changed(given: any(Show) | any(Debug)) -> String:',
      '  let v = given',
      '  if v is Counter:',
      '    v.n += 1',
      '    v.bump()',
      '  match v:',
      '    case Counter as c: `${c.n}`',
      '    case _: "other"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'kind(Counter{n: 1} as any(Show))',
      'kind(Counter{n: 2} as any(Debug))',
      'read(Counter{n: 3} as any(Show))',
      'read(Counter{n: 4} as any(Debug))',
      'changed(Counter{n: 5} as any(Show))',
      'changed(Counter{n: 6} as any(Debug))',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('1|2|3|4|16|17');
  });

  it('decides an equality whose literal side is parenthesized, as one written bare', () => {
    expect(decidedOf('fn f(u: Int) -> Bool: u == "a"')).toEqual([false]);
    expect(decidedOf('fn f(u: Int) -> Bool: u == ("a")')).toEqual([false]);
  });
});

describe('a case that cannot run is reported once, by its one owner (design 7)', () => {
  const unreachable = unreachableCase.code;
  const ruledOut = heldNoValue.code;
  it.each([
    {
      name: 'a second case for a member',
      type: 'Int | String',
      cases: ['case Int', 'case Int', 'case _'],
      code: unreachable,
      span: 'Int',
    },
    {
      name: 'a literal after every member',
      type: 'Int | String',
      cases: ['case Int', 'case String', 'case 5'],
      code: unreachable,
      span: '5',
    },
    {
      name: 'a literal of another base',
      type: 'Int',
      cases: ['case "a"', 'case _'],
      code: ruledOut,
      span: '"a"',
    },
    {
      name: 'a literal of another base after a catch-all',
      type: 'Int',
      cases: ['case _', 'case "a"'],
      code: ruledOut,
      span: '"a"',
    },
    {
      name: 'a guarded literal of another base',
      type: 'Int',
      cases: ['case "a" if true', 'case _'],
      code: ruledOut,
      span: '"a"',
    },
    {
      name: 'a field compared with another base',
      type: 'P',
      cases: ['case P{x == "a"}', 'case _'],
      code: ruledOut,
      span: 'P{x == "a"}',
    },
    {
      name: 'none where none is held',
      type: 'Int',
      cases: ['case none', 'case _'],
      code: ruledOut,
      span: 'none',
    },
    {
      name: 'a second none',
      type: 'Int?',
      cases: ['case none', 'case none', 'case _'],
      code: unreachable,
      span: 'none',
    },
    {
      name: 'a variant whose payload is empty (Rule 8)',
      type: 'Result<Int, Never>',
      cases: ['case Ok(v)', 'case Err(e)'],
      code: ruledOut,
      span: 'Err(e)',
    },
  ])('$name', ({ type, cases, code, span }) => {
    const text = [
      'struct P { x: Int }',
      `fn f(x: ${type}) -> Int:`,
      '  match x:',
      ...cases.map((each) => `    ${each}: 1`),
    ];
    expect(reported(text.join('\n'))).toEqual(reportedOnce(code, span));
  });

  it.each([
    ['a literal of another base', 'Int', 'x is "a"', false],
    ['a variant whose payload is empty (Rule 8)', 'Result<Int, Never>', 'x is Err(_)', false],
    ['every value of a one-variant subject (Rule 8)', 'Result<Int, Never>', 'x is Ok(_)', true],
  ])('decides a condition on %s, once', (_case, type, test, always) => {
    expect(decidedOf(`fn f(x: ${type}) -> Bool: ${test}`)).toEqual([always]);
  });
});

describe('a pattern selecting several members of a union', () => {
  it('tells a tuple pattern to name its member through an alias (B146)', () => {
    const several = diagnosticsOf(
      'type Pair = (Int, String)',
      'fn f(x: Pair | (Int, Bool)) -> Int:',
      '  match x:',
      '    case (n, s): n',
      '    case _: 0',
    ).find(({ code }) => code === checkerDiagnostics.severalMembers.code);
    expect(several?.message).toContain("as in 'case Pair as p'");
  });

  it('is refused once: it covers nothing, and the match reports nothing of what it leaves', () => {
    const declarations = ['struct Box<V> { v: V }', 'fn f(x: Box<Int> | Box<String>) -> Int:'];
    const cases = ['  match x:', '    case Box{v}: 1', '    case _: 0'];
    const { severalMembers } = checkerDiagnostics;
    expect(codesOf(...declarations, ...cases)).toEqual([severalMembers.code]);
    expect(codesOf(...declarations, ...cases.slice(0, 2))).toEqual([severalMembers.code]);
  });
});

describe('a type match meets by its relations, a type matched whole meeting what it refines (Rule 9)', () => {
  it('matches a literal and a difference whole by their base, and inside another type by its variance', () => {
    const declarations = [
      'struct Box<T> { v: T }',
      'type Tag<T> = match T:',
      '  case String: "str"',
      '  case Box<Int>: "box"',
      '  case _: "other"',
    ];
    expect(
      codesOf(
        ...declarations,
        'fn a(x: Tag<"a">) -> "str": x',
        'fn b(x: Tag<String - "">) -> "str": x',
        'fn c(x: Tag<Box<Int - 0>>) -> "box": x',
      ),
    ).toEqual([]);
  });
});

describe('a type match binds a variable to one type, in any order of members (Rule 14.5)', () => {
  const declarations = [
    'struct Box<T> { v: T }',
    'struct Wrap<T> { v: T }',
    'type Each<T> = match T:',
    '  case Wrap<Box<infer U>?>: U',
    '  case _: "no"',
    'type Beside<T> = match T:',
    '  case Wrap<Box<infer U> | Box<String>>: U',
    '  case _: "no"',
    'type Rest<T> = match T:',
    '  case Wrap<infer U | None>: U',
    '  case _: "no"',
  ];
  /** Checks `use` reduces to `type`: each fits where the other is expected. */
  const reducesTo = (use: string, type: string) =>
    codesOf(...declarations, `fn a(x: ${use}) -> ${type}: x`, `fn b(x: ${type}) -> ${use}: x`);

  it.each([
    ['Each<Wrap<Box<Int> | Box<String> | None>>', '"no"'],
    ['Each<Wrap<Box<String> | Box<Int> | None>>', '"no"'],
    ['Each<Wrap<None | Box<Int>>>', 'Int'],
    ['Beside<Wrap<Box<Int> | Box<String>>>', 'Int'],
    ['Beside<Wrap<Box<String> | Box<Int>>>', 'Int'],
    ['Rest<Wrap<None | Int | String>>', 'Int | String'],
  ])('reduces %s to %s', (use, type) => {
    expect(reducesTo(use, type)).toEqual([]);
  });
});

describe('one judge of what a pattern covers (design 7)', () => {
  it('is always true for alternatives covering every variant', () => {
    const declarations = ['enum Color { Red, Green }', 'fn f(c: Color) -> Bool: c is Red | Green'];
    expect(codesOf(...declarations)).toEqual([decidedCondition.code]);
  });
});
