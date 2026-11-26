/**
 * End-to-end verification of docs/proposals/done/19-narrowing.md: one test per row of its 'What
 * changes in behaviour' table, compiled, diagnosed and, where it compiles, run. The rules the table
 * doesn't spell out are in proposal-19-rules.test.ts, the `match` equivalence in
 * proposal-19-equivalence.test.ts.
 */

import { describe, expect, it } from 'vitest';
import { parserDiagnostics } from '../../../parser/diagnostics.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import {
  codesButUnassigned,
  decidedCondition,
  decision,
  fn,
  gives,
  operatorTypes,
  unknownField,
} from './narrowing.test-kit.ts';

const {
  redundantOptional: { code: redundantOptional },
} = checkerDiagnostics;

describe('proposal 19 behaviour table: row by row', () => {
  it('row 1: `if x is not None: x + 1` reads x as an Int', async () => {
    expect(codesButUnassigned(fn('x: Int?', 'Int', 'if x is not None: x + 1 else: 0'))).toEqual([]);
    const f = fn('x: Int?', 'String', 'if x is not None: `n = ${x + 1}` else: "none"');
    expect(await gives('f(1) + f(none)', f)).toBe('n = 2none');
  });

  it('row 2: `if x != none: x + 1`', async () => {
    expect(codesButUnassigned(fn('x: Int?', 'Int', 'if x != none: x + 1 else: 0'))).toEqual([]);
    expect(
      await gives('`${f(1)} ${f(none)}`', fn('x: Int?', 'Int', 'if x != none: x + 1 else: 0')),
    ).toBe('2 0');
  });

  it('row 3: an early return teaches the rest of the block', async () => {
    const f = fn('x: Int?', 'Int', 'if x is None: return 0', 'x * 2');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(4)} ${f(none)}`', f)).toBe('8 0');
  });

  it('row 4: `if not (x is None): x + 1`', async () => {
    const f = fn('x: Int?', 'Int', 'if not (x is None): x + 1 else: 0');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(4)} ${f(none)}`', f)).toBe('5 0');
  });

  it('row 5: a disjunctive early return leaves both names present', async () => {
    const f = fn('a: Int?, b: Int?', 'Int', 'if a is None or b is None: return -1', 'a + b');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(1, 2)} ${f(none, 2)} ${f(1, none)} ${f(none, none)}`', f)).toBe(
      '3 -1 -1 -1',
    );
  });

  it('row 6: `if x is Int: x + 1` on Int | String', async () => {
    const f = fn('x: Int | String', 'String', 'if x is Int: `${x + 1}` else: x');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('f(1) + f("s")', f)).toBe('2s');
  });

  it('row 7: a `let x: Int? = …` starts a narrowing test like a parameter', async () => {
    const f = [
      'fn pick(n: Int) -> Int?: if n > 0: n else: none',
      fn('n: Int', 'Int', 'let x: Int? = pick(n)', 'if x is not None: x + 1 else: 0'),
    ].join('\n');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(1)} ${f(0)}`', f)).toBe('2 0');
  });

  it('row 8: `let x: Int? = none`, `x = 5`, then `x + 1`', async () => {
    const f = fn('n: Int', 'Int', 'let x: Int? = none', 'x = 5', 'x + 1');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(0)}`', f)).toBe('6');
  });

  it('row 9: a `let` a lambda assigns does not narrow', () => {
    const f = fn(
      'n: Int',
      'Int',
      'let x: Int? = n',
      'fn g():',
      '  x = none',
      'g()',
      'if x is not None: x + 1 else: 0',
    );
    expect(codesButUnassigned(f)).toEqual([operatorTypes]);
  });

  it('row 10: a read through a handle does not narrow', () => {
    const f = [
      'shared struct H { when: Int? }',
      fn('self: H', 'Int', 'if self->when is not None: self->when + 1 else: 0'),
    ].join('\n');
    expect(codesButUnassigned(f)).toContain(operatorTypes);
  });

  it('row 11: `x is not Ok{value}` is still an error: is not binds nothing', () => {
    const f = fn('x: Result<Int>', 'Int', 'if x is not Ok{value}: 0 else: 1');
    const found = codesButUnassigned(f);
    expect(found.length).toBeGreaterThan(0);
    expect(found).not.toContain(parserDiagnostics.expected.code);
  });

  it('row 12: `case Rejected(by, ...) as r` then `r.by` reads the field', async () => {
    const f = `${decision}${fn(
      'd: Decision',
      'String',
      'match d:',
      '  case Rejected(...) as r: r.by',
      '  case _: "accepted"',
    )}`;
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('f(Rejected("me", "x")) + f(Approved)', f)).toBe('meaccepted');
  });

  it('row 13: `x ?? 0` after `if x is None: return 0` is a warning', async () => {
    const f = fn('x: Int?', 'Int', 'if x is None: return 0', 'x ?? 7');
    expect(codesButUnassigned(f)).toEqual([redundantOptional]);
    expect(await gives('`${f(4)} ${f(none)}`', f)).toBe('4 0');
  });

  it('row 14: `5 ?? 0` is a warning, no longer an error', async () => {
    expect(codesButUnassigned(fn('', 'Int', '5 ?? 0'))).toEqual([redundantOptional]);
    expect(await gives('`${f()}`', fn('', 'Int', '5 ?? 0'))).toBe('5');
  });

  it('row 15: `x ?? y` on an unconstrained T compiles, at either instantiation', async () => {
    const f = 'fn f<T>(x: T, y: T) -> T: x ?? y';
    expect(codesButUnassigned(f)).toEqual([]);
    const body = '`${f<Int>(1, 2)} ${f<Int?>(none, 3) ?? 0} ${f<Int?>(4, 3) ?? 0}`';
    expect(await gives(body, f)).toBe('1 3 4');
  });

  it('row 16: `5?.toString()` is a warning', () => {
    expect(codesButUnassigned(fn('', 'String', '5?.toString() ?? ""'))).toContain(
      redundantOptional,
    );
    expect(
      codesButUnassigned(fn('', 'String', '5?.toString() ?? ""')).filter(
        (c) => c >= 5000 && c < 5400,
      ),
    ).toEqual([]);
  });

  it('row 17: a chained comparison narrows and runs its operand once', async () => {
    const f = [
      'fn pick() -> Int?: 2',
      fn('n: Int?', 'Int', 'if none != n < 3: n + 1 else: 0'),
    ].join('\n');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(2)} ${f(none)} ${f(9)}`', f)).toBe('3 0 0');
  });

  it('row 18: `let y = x` after a test reads as an Int', async () => {
    const f = fn('x: Int?', 'Int', 'if x != none:', '  let y = x', '  return y + 1', '0');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(1)} ${f(none)}`', f)).toBe('2 0');
  });

  it('row 19: `y = none` after `let y = x` compiles: y is an Int?', async () => {
    const f = fn(
      'x: Int?',
      'Int',
      'if x != none:',
      '  let y = x',
      '  y = none',
      '  return y ?? 9',
      '0',
    );
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(1)}`', f)).toBe('9');
  });

  it('row 20: `d is not Approved` then `d.by` on Decision | Int is still an error', () => {
    const f = `${decision}${fn('d: Decision | Int', 'String', 'if d is not Approved: d.by else: ""')}`;
    expect(codesButUnassigned(f)).toContain(unknownField);
  });

  it('row 21: an `elif` narrowing makes always true warns 5421, suggesting else:', () => {
    const f = [
      'type Status = "draft" | "sent"',
      'fn pr(s: String): none',
      'fn f(s: Status):',
      '  if s is "draft": pr("D")',
      '  elif s is "sent": pr("S")',
    ].join('\n');
    const { codes: found, spanTexts } = reported(f);
    const at = found.flatMap((code, i) => (code === decidedCondition ? [spanTexts[i]] : []));
    expect(at).toEqual(['s is "sent"']);
  });
});
