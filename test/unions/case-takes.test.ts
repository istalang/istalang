/**
 * What a case takes (type-consumers phase C): each pattern head takes one thing, from which both
 * what it surely matches and its row for exhaustiveness are read, so a later case's binder and
 * coverage agree; a downcast is a test of its own, not a guard; and what a difference takes out of
 * a part is the algebra's one rule, a pattern's type taking by it too.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../../src/compiler/checker/check.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { idOf } from '../../src/compiler/program/program.test-kit.ts';
import { codesOf, completionNamesAt, hoverCodeAt } from '../written-types.test-kit.ts';

const { heldNoValue, nonExhaustiveMatch, unreachableCase } = checkerDiagnostics;

/** A trait, and a struct and `Int` meeting it. */
const shows = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'struct P { x: Int }',
  'fn show(self: P) -> String: "p"',
  'fn show(self: Int) -> String: "i"',
];

describe('what a case takes', () => {
  it('rules out a case only what a difference takes out of an open part reaches (§11.3)', () => {
    expect(
      codesOf(
        'fn f<T>(d: (T, Int) - (None, 0)) -> Int:',
        '  match d:',
        '    case (none, 0): 0',
        '    case _: 1',
      ),
    ).toEqual([heldNoValue.code]);
  });

  it('rules out a case only what a difference takes out of part of a member reaches (§11.3)', () => {
    expect(
      codesOf(
        'fn f(d: (Int?, Bool) - (0, false)) -> Int:',
        '  match d:',
        '    case (0, false): 0',
        '    case _: 1',
      ),
    ).toEqual([heldNoValue.code]);
  });

  it('covers what an or-pattern takes beside an alternative acting as a guard (§11.3)', () => {
    const subject = ['struct S { a: Int }', 'fn f(x: Bool | S) -> Int:', '  match x:'];
    expect(
      codesOf(...subject, '    case true | S{a > 0}: 1', '    case false: 2', '    case S: 3'),
    ).toEqual([]);
    expect(
      codesOf(...subject, '    case true: 0', '    case true | S{a > 0}: 1', '    case _: 2'),
    ).toEqual([]);
    expect(
      codesOf(...subject, '    case true | S{a > 0}: 1', '    case true: 2', '    case _: 3'),
    ).toEqual([unreachableCase.code]);
    const nested = ['struct S { a: Int }', 'fn f(x: (Bool | S, Int)) -> Int:', '  match x:'];
    expect(
      codesOf(
        ...nested,
        '    case (true | S{a > 0}, _): 1',
        '    case (false, _): 2',
        '    case (S, _): 3',
      ),
    ).toEqual([]);
    expect(
      codesOf(
        ...nested,
        '    case (true | S{a > 0}, _): 1',
        '    case (true, 0): 2',
        '    case _: 3',
      ),
    ).toEqual([unreachableCase.code]);
  });

  it('warns of a downcast an earlier unguarded one took (§11.1)', () => {
    const cases = ['    case Int: 2', '    case _: 3'];
    expect(
      codesOf(...shows, 'fn f(x: any(Shows)) -> Int:', '  match x:', '    case Int: 1', ...cases),
    ).toEqual([unreachableCase.code]);
    expect(
      codesOf(
        ...shows,
        'fn f(x: any(Shows), c: Bool) -> Int:',
        '  match x:',
        '    case Int if c: 1',
        ...cases,
      ),
    ).toEqual([]);
  });

  it('keeps every downcast that tests more of the value it selects reachable', () => {
    expect(
      codesOf(
        ...shows,
        'fn f(v: any(Shows)) -> Int:',
        '  match v:',
        '    case P{x == 0}: 0',
        '    case P{x == 1}: 1',
        '    case P: 2',
        '    case _: 3',
      ),
    ).toEqual([]);
  });

  it('composes an alternative of a literal and a variant (Rule 14.4)', () => {
    const lines = [
      'enum E { A, B }',
      'fn f(x: Int | E) -> Int:',
      '  match x:',
      '    case 0 | A: 0',
      '    case A: 1',
      '    case ‸v: 2',
    ];
    expect(hoverCodeAt(...lines)).toEqual(['(variable) v: Int - 0 | E']);
    expect(codesOf(...lines.map((line) => line.replace('‸', '')))).toEqual([unreachableCase.code]);
  });

  it('covers a union of Bool and String by its literals and its type', () => {
    const subject = ['fn f(x: Bool | String) -> Int:', '  match x:'];
    expect(
      codesOf(...subject, '    case true: 0', '    case false: 1', '    case String: 2'),
    ).toEqual([]);
    expect(
      codesOf(
        ...subject,
        '    case true: 0',
        '    case true: 1',
        '    case false: 2',
        '    case String: 3',
      ),
    ).toEqual([unreachableCase.code]);
  });

  it('splits a recursive array type into its lengths (§11.3)', () => {
    const rose = ['type Rose = Array<Rose>', 'fn f(x: Rose) -> Int:', '  match x:'];
    expect(codesOf(...rose, '    case []: 0')).toEqual([nonExhaustiveMatch.code]);
    expect(codesOf(...rose, '    case []: 0', '    case []: 1', '    case _: 2')).toEqual([
      unreachableCase.code,
    ]);
  });

  it('offers a downcast a value a difference left of an `any` type may hold', () => {
    const names = completionNamesAt(
      ...shows,
      'fn f(v: any(Shows) - Int) -> Int:',
      '  match v:',
      '    case ‸',
    );
    expect(names).toContain('P');
    expect(names).not.toContain('Int');
  });

  it('binds what a difference leaves whole after a case testing an item (§11.3)', () => {
    const lines = [
      'fn f(d: (Bool, Bool) - (true, true)) -> Int:',
      '  match d:',
      '    case (false, _): 0',
      '    case ‸v: 1',
    ];
    expect(hoverCodeAt(...lines)).toEqual(['(variable) v: (Bool, Bool) - (true, true)']);
  });

  it('covers an array of differences alike whichever match fixes the longer lengths', () => {
    const short = ['    case []: 0', '    case [(false, _)]: 1'];
    const long = ['    case [_, (true, false), ..._]: 2', '    case [_, _]: 3'];
    const of = (...matches: (readonly string[])[]) =>
      codesOf(
        'fn f(a: Array<(Bool, Bool) - (true, true)>) -> Int:',
        ...matches.flatMap((cases, at) => [`  const r${at} = match a:`, ...cases]),
        '  0',
      );
    const byCode = (a: number, b: number) => a - b;
    const alone = [...of(short), ...of(long)].toSorted(byCode);
    expect(of(short, long).toSorted(byCode)).toEqual(alone);
    expect(of(long, short).toSorted(byCode)).toEqual(alone);
  });

  it('covers after an edit of what its subject reads as a fresh checker does', () => {
    const main = idOf('main.ista');
    const text = (variants: string) =>
      [
        `enum E { ${variants} }`,
        'fn f(x: (E, Bool) - (A, true)) -> Int:',
        '  match x:',
        '    case (A, false): 0',
        '    case (B, _): 1',
      ].join('\n');
    const codes = (checked: ReturnType<typeof checkProgram>) =>
      checked.diagnosticsOf(main).map(({ code }) => code);
    const before = stdProgramOf({ 'main.ista': text('A, B') });
    expect(codes(checkProgram(before))).toEqual([]);
    const after = stdProgramOf({ 'main.ista': text('A, B, C') }, before);
    const fresh = stdProgramOf({ 'main.ista': text('A, B, C') });
    expect(codes(checkProgram(after, { previous: before }))).toEqual(codes(checkProgram(fresh)));
    expect(codes(checkProgram(fresh))).toEqual([nonExhaustiveMatch.code]);
  });
});
