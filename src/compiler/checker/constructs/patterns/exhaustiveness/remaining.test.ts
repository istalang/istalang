/**
 * What a `match`'s earlier cases leave of an enum's value (§11.4, proposal 19 Rule 3), as checking
 * reports it: exhaustive when every variant is taken, whole or in alternatives or by a binder; a
 * variant no unguarded case takes whole reported missing; a case the earlier ones took, or one a
 * test already ruled out, warned of; and a large enum covered case by case.
 */

import { describe, expect, it } from 'vitest';
import { codesOf } from '../../../../../../test/written-types.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { nonExhaustiveMatch, unreachableCase, heldNoValue } = checkerDiagnostics;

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

  it('covers an 80-variant enum case by case', () => {
    const variants = Array.from({ length: 80 }, (_, i) => `  V${i}(v: Int)`);
    const cases = Array.from({ length: 80 }, (_, i) => `    case V${i}(x): x`);
    const found = codesOf('enum Big:', ...variants, 'fn f(b: Big) -> Int:', '  match b:', ...cases);
    expect(found).toEqual([]);
  });
});
