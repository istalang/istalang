/**
 * Expressions with bodies (§11.1, §15.4): `if` chains as values, `match` with field patterns, renames
 * and guards, `select` with and without `await`, its `else` case, and block expressions.
 */

import { describe, expect, it } from 'vitest';
import {
  block,
  bodyOf as body,
  dumpClean,
  expressionStatement,
  ifThen,
  lines,
  named,
} from '../../parse.test-kit.ts';

describe('if', () => {
  it('is a value with one-line branches', () => {
    expect(dumpClean('expression', 'if a: 1 else: 2')).toBe(ifThen('a', body('1'), body('2')));
  });
});

describe('match', () => {
  it('binds, renames, guards and falls back', () => {
    const text = lines(
      'match d:',
      '    case Approved{by}: by',
      '    case Rejected{reason as why} if why != "":',
      '        why',
      '    case _: "x"',
    );
    expect(dumpClean('statement', text)).toBe(
      expressionStatement(
        `(Match d [(MatchCase (StructPattern ${named('Approved')} [(BindFieldPattern by _)] _) _ ${body('by')}) (MatchCase (StructPattern ${named('Rejected')} [(BindFieldPattern reason why)] _) (Binary why != "") ${body('why')}) (MatchCase (WildcardPattern) _ ${body('"x"')})])`,
      ),
    );
  });
});

describe('select', () => {
  const receive = '(Call (MemberAccess box receive) [])';

  it('is one node with await when it waits', () => {
    const text = lines(
      'await select:',
      '    case box.receive() as msg: msg',
      '    case time.delay(5d): none',
    );
    expect(dumpClean('statement', text)).toBe(
      expressionStatement(
        `(Select awaits [(SelectCase ${receive} msg ${body('msg')}) (SelectCase (Call (MemberAccess time delay) [432000000ms]) _ ${body('none')})] _)`,
      ),
    );
  });

  it('keeps else as its last case', () => {
    const text = lines('select:', '    case box.receive() as msg: msg', '    else: none');
    expect(dumpClean('statement', text)).toBe(
      expressionStatement(
        `(Select [(SelectCase ${receive} msg ${body('msg')})] (ElseClause ${body('none')}))`,
      ),
    );
  });

  it("binds after its future's `as`, an upcast future written in parentheses", () => {
    const text = lines('select:', '    case f ?? g as v: v', '    case (f as T) as w: w');
    const upcast = '(Parenthesized (Upcast f (NamedType [T] [])))';
    expect(dumpClean('statement', text)).toBe(
      expressionStatement(
        `(Select [(SelectCase (Binary f ?? g) v ${body('v')}) (SelectCase ${upcast} w ${body('w')})] _)`,
      ),
    );
  });
});

describe('block expressions', () => {
  it('have statements and a value', () => {
    expect(dumpClean('expression', '{ const t = a * b; t + 1 }')).toBe(
      `(BlockExpression ${block('(VariableDeclaration [(NamePattern [t] [])] _ (Binary a * b))', expressionStatement('(Binary t + 1)'))})`,
    );
  });
});
