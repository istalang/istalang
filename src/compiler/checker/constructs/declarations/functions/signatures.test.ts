/**
 * A parameter's `&` (§7.3) read through the parentheses around its type, as the parser reads a
 * grouped type, so the checker adds no error of its own to the parser's; and refused a default,
 * which is a value where `&` passes a place.
 */

import { describe, expect, it } from 'vitest';
import { reportedOnce } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { parserDiagnostics } from '../../../../parser/diagnostics.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

describe('a parameter written by reference', () => {
  it('stays one in parentheses, where only the parser refuses its &', () => {
    expect(reported('fn bump(n: (&Int)):\n  n += 1')).toEqual(
      reportedOnce(parserDiagnostics.misplacedReference.code, '&Int'),
    );
  });

  it('takes no default, which is a value, not a place', () => {
    expect(reported('fn f(a: &Int = 3) -> Int: a + 1')).toEqual(
      reportedOnce(checkerDiagnostics.referenceDefault.code, '3'),
    );
  });
});
