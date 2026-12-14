/**
 * Every let-go names only registers some path reaching it leaves owning (definition/analysis/
 * empty-registers.ts `emptyBefore`): lowering lists every owning register at a scope's end and in
 * the epilogues, most of which a move at their last use emptied already. The one home of the rule:
 * a backend prints a let-go as it stands.
 *
 * Dropping a register no path leaves owning lets go of nothing less: soundness rests on
 * `emptyBefore`, which the ownership verifier's states hold (test/sweep skipped-let-gos).
 */

import { emptyBefore } from '../../definition/analysis/empty-registers.ts';
import { editedCode } from '../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { EntryFacts } from './entry-facts.ts';

/** `code` with each let-go and epilogue less the registers it finds empty. */
export function withExactReleases(code: CodeFunction, { owning }: EntryFacts): CodeFunction {
  const empty = emptyBefore(code, owning);
  return editedCode(code, (subject, at) => {
    switch (subject.kind) {
      case 'letGo': {
        const kept = subject.registers.filter((register) => !empty(at, register));
        if (kept.length === subject.registers.length) {
          return [subject];
        }
        return kept.length === 0 ? [] : [{ ...subject, registers: kept }];
      }
      case 'return': {
        const kept = subject.releasing.filter((register) => !empty(at, register));
        return kept.length === subject.releasing.length
          ? [subject]
          : [{ ...subject, releasing: kept }];
      }
      default:
        return [subject];
    }
  });
}
