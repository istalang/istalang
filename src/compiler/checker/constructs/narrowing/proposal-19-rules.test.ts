/**
 * Proposal 19's rules the behaviour table doesn't spell out: variant facts' reach, what narrows
 * and what never does, loops, lambdas, writes through a narrowed `let`, and the warnings a test
 * narrowing decides.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { decidedWordingsOf } from '../../check.test-kit.ts';

describe('proposal 19 rules beyond the table', () => {
  it('the `else:` hint is textual: the warning says to write else:', () => {
    const f = [
      'type Status = "draft" | "sent"',
      'fn pr(s: String): none',
      'fn f(s: Status):',
      '  if s is "draft": pr("D")',
      '  elif s is "sent": pr("S")',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': f }), 'main.ista');
    expect(decidedWordingsOf(diagnostics).filter((each) => each !== undefined)).toEqual([
      'elseInstead',
    ]);
  });
});
