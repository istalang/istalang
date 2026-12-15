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
import { decidedValuesOf } from '../../src/compiler/checker/check.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import type { Diagnostic } from '../../src/foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../src/foundation/text/span.ts';
import { codesOf, hoverCodeAt, runMain } from '../written-types.test-kit.ts';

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

  it('decides an equality whose literal side is parenthesized, as one written bare', () => {
    expect(decidedOf('fn f(u: Int) -> Bool: u == "a"')).toEqual([false]);
    expect(decidedOf('fn f(u: Int) -> Bool: u == ("a")')).toEqual([false]);
  });
});

describe('a case that cannot run is reported once, by its one owner (design 7)', () => {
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
});
