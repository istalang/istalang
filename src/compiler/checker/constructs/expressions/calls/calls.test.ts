/**
 * What a call's callee may name (§6.2, §8.2): a trait names no type, so nothing converts into it,
 * and calling one is refused, whether written as a call or as the head of a short form (§6.5).
 */

import { describe, expect, it } from 'vitest';
import { reportedOnce } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

describe('a call naming a trait', () => {
  it('is refused', () => {
    const text = ['fn x() -> Int: 1', 'fn f(): _ = Stringable(fn(): x())'].join('\n');
    expect(reported(text)).toEqual(reportedOnce(checkerDiagnostics.notCallable.code, 'Stringable'));
  });
});
