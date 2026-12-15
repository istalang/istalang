/**
 * Deletes the instructions no path from an entry's start reaches, such as a block's let-gos written
 * after a `return` jumped to the epilogue. Only unreached code names an unreached instruction, so
 * no label kept moves.
 */

import { successorsOf } from '../../../definition/instructions/instruction.ts';
import { editedCode } from '../../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import { nodesReachedFrom } from '../../../foundation/structures/graphs/reachable.ts';

/** `code` less what no path from its start reaches. */
export function withoutUnreachableCode(code: CodeFunction): CodeFunction {
  const { instructions } = code;
  const reached = nodesReachedFrom([0], (at) => {
    const subject = instructions[at];
    return subject === undefined ? [] : successorsOf(subject, at);
  });
  return editedCode(code, (subject, at) => (reached.has(at) ? [subject] : []));
}
