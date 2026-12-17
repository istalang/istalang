/**
 * How code taking an argument may treat it (§6.1, §6.4), the one reading of a passing's `esc`: only
 * read it (by value, no `esc`), keep it (by value, `esc`), or as no word says (by `&`, which lends a
 * place, or where no parameter is known). Lifetimes reads what no word says as kept, a leak being the
 * safe side; the words rule reads it as no claim, an error needing one.
 */

import type { Passing } from './passing.ts';

export type ArgumentTaking = 'read' | 'unsaid' | 'kept';

/** How a parameter passing `passing`, where one is known, takes its argument. */
export function argumentTaking(passing: Passing | undefined): ArgumentTaking {
  if (passing?.kind !== 'value') {
    return 'unsaid';
  }
  return passing.esc ? 'kept' : 'read';
}
