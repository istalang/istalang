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

const { nonExhaustiveMatch, unreachableCase } = checkerDiagnostics;

/** A trait, and a struct and `Int` meeting it. */
const shows = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'struct P { x: Int }',
  'fn show(self: P) -> String: "p"',
  'fn show(self: Int) -> String: "i"',
];

describe('what a case takes', () => {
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
