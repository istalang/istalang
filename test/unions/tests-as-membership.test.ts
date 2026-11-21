/**
 * Proposal 21's pattern rows (phase 6): a test is membership (Rule 9), what a case selects is the
 * meet of its subject with what the pattern covers and what remains the difference (Rule 14.4),
 * `Bool` is `true | false` (Rule 7), an empty variant needs no case (Rule 8) and an `any` type is
 * covered only by `_` (Rule 13).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { codesOf, hoverCodeAt, runMain } from '../written-types.test-kit.ts';

const { decidedCondition, unreachableCase, heldNoValue } = checkerDiagnostics;

/** The hover of the binder `name` a case of `match x` binds, after `cases` on `x: type`. */
function binderOf(type: string, cases: readonly string[], name: string): readonly string[] {
  return (
    hoverCodeAt(
      `fn f(x: ${type}) -> Unit:`,
      '  match x:',
      ...cases.map((each) => `    ${each}: ()`),
      `    case ‸${name}: ()`,
    ) ?? []
  );
}

describe('exhaustiveness splits a type as the algebra does', () => {
  it('needs no case for a variant whose payload is empty (Rule 8)', () => {
    expect(
      codesOf(
        'enum Res<T, E> { Ok(value: T), Err(error: E) }',
        'fn f(r: Res<Int, Never>) -> Int:',
        '  match r:',
        '    case Ok(v): v',
      ),
    ).toEqual([]);
  });

  it('names a value of an open type the cases leave, as the algebra samples it', () => {
    const missing = (type: string, cases: readonly string[]) => {
      const text = [
        `fn f(x: ${type}) -> Int:`,
        '  match x:',
        ...cases.map((each) => `    ${each}: 1`),
      ];
      const program = stdProgramOf({ 'main.ista': text.join('\n') });
      return diagnosedAt(program, 'main.ista').diagnostics.map(({ message }) => message);
    };
    expect(missing('Int', ['case 0', 'case 1'])).toEqual([
      "This 'match' doesn't handle 2; add a case, or end with 'case _'.",
    ]);
    expect(missing('(String, Bool)', ['case ("", true)', 'case (_, false)'])).toEqual([
      `This 'match' doesn't handle ("a", true); add a case, or end with 'case _'.`,
    ]);
  });
});

describe('what a case leaves of its subject is the difference (Rule 14.4)', () => {
  it('leaves false of a Bool after case true (Rule 7)', () => {
    expect(binderOf('Bool', ['case true'], 'b')).toEqual(['(variable) b: false']);
  });

  it('leaves an Int less the literal taken, beside the other members', () => {
    expect(binderOf('Int | String', ['case 1'], 'v')).toEqual(['(variable) v: Int - 1 | String']);
  });

  it('leaves an any type less the type a downcast took', () => {
    expect(binderOf('any(Stringable)', ['case Int'], 'rest')).toEqual([
      '(variable) rest: any(Stringable) - Int',
    ]);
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
});

describe('a test is membership (Rule 9)', () => {
  it('is always true for a literal tested against its base (B136)', () => {
    expect(codesOf('fn f(x: "a") -> Bool: x is String')).toEqual([decidedCondition.code]);
  });

  it('never sees a one-element tuple as its element (B131)', async () => {
    expect(codesOf('fn f(x: (None,)) -> Bool: x is none')).toEqual([decidedCondition.code]);
    expect(codesOf('fn f(x: (None,)) -> Bool: x == none')).toEqual([decidedCondition.code]);
    const declarations = ['fn isNone<T>(t: T) -> Bool: t == none'];
    expect(await runMain('Bool', 'isNone((none,))', declarations)).toBe(false);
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

  it('judges a case against the subject, an earlier case against the cases before', () => {
    expect(
      codesOf(
        'fn f(x: Int | String) -> Int:',
        '  match x:',
        '    case Int: 1',
        '    case Int: 2',
        '    case _: 3',
      ),
    ).toEqual([unreachableCase.code]);
    expect(
      codesOf('fn f(x: Int) -> Int:', '  match x:', '    case "a": 1', '    case _: 2'),
    ).toEqual([heldNoValue.code]);
  });
});

describe('a pattern selecting several members of a union', () => {
  it('tells a tuple pattern to name its member through an alias (B146)', () => {
    const text = [
      'type Pair = (Int, String)',
      'fn f(x: Pair | (Int, Bool)) -> Int:',
      '  match x:',
      '    case (n, s): n',
      '    case _: 0',
    ];
    const { diagnostics } = diagnosedAt(
      stdProgramOf({ 'main.ista': text.join('\n') }),
      'main.ista',
    );
    const several = diagnostics.find(({ code }) => code === checkerDiagnostics.severalMembers.code);
    expect(several?.message).toContain("as in 'case Pair as p'");
  });
});

describe('a type match stays exact, a type matched whole meeting what it refines (Rule 9)', () => {
  it('matches a literal and a difference whole by their base, nothing inside another type', () => {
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
        'fn c(x: Tag<Box<Int - 0>>) -> "other": x',
      ),
    ).toEqual([]);
  });
});
