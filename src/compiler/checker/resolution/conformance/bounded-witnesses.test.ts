/**
 * A witness search chooses between the overloads a call chooses between (§6.3, §8.2): a
 * candidate's bounds are judged within the search, and one bounded by a goal the search is running
 * yields, since its instantiation would never end.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

// A witness is chosen between the overloads a call chooses between: a candidate whose found
// type arguments miss its bounds yields to one meeting them, judged on the goals the search runs,
// where a trait goal still being chosen counts as unmet (witnesses/witness-outcomes.ts).
describe('a witness among bounded overloads', () => {
  it('explains a wrong witness result using the arguments its matching prefix identified', () => {
    const main = [
      'trait Need { fn read(self: Self) -> (Int, String) }',
      'struct S {}',
      'fn read<T>(self: S) -> (T, Bool): panic("never")',
      'fn take<T: Need>(v: T) -> Int: 0',
      'fn f(s: S) -> Int: take(s)',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ main }), 'main');
    expect(diagnostics.map(({ code, message }) => [code, message])).toEqual([
      [
        checkerDiagnostics.notConforming.code,
        "S doesn't satisfy Need: it needs 'read' giving (Int, String), where the one declared gives (Int, Bool).",
      ],
    ]);
  });

  // A candidate bounded by the goal its search runs would be a witness cycle never ending, so
  // its bound counts as unmet there and the other candidate is the witness.
});
