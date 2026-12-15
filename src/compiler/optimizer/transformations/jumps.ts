/**
 * Jumps go straight where they end up: a label naming a `jump` names that jump's target instead,
 * followed to the end of the chain, and a `jump` to the instruction after it is deleted, since
 * control falls there anyway. The one home of that rule: lowering writes every jump its flow takes,
 * and codegen prints control as the code says.
 *
 * - A `given` keeps its target: traces find where an entry's body begins from it
 *   (codegen/program-debug.ts `bodyStart`).
 * - A chain of jumps closing on itself, a loop doing nothing, keeps its last step.
 * - Rejected: a jump to a `return` releasing nothing made that `return`, as the structured print
 *   then needs no block to leave: 0.5% of the supplier form's release code, measured.
 */

import { instruction as instructionSchema } from '../../../definition/instructions/instruction.ts';
import { renumbered } from '../../../definition/references.ts';
import { editedCode } from '../../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';

/** `code` with its jumps threaded and those to the next instruction deleted. */
export function withThreadedJumps(code: CodeFunction): CodeFunction {
  const { instructions } = code;
  /** Where control entering `label` ends up, past the jumps there. */
  const landing = (label: number): number => {
    const seen = new Set<number>();
    let at = label;
    for (let step = instructions[at]; step?.kind === 'jump' && !seen.has(at); ) {
      seen.add(at);
      at = step.target;
      step = instructions[at];
    }
    return at;
  };
  return editedCode(code, (subject, at) => {
    if (subject.kind === 'jump' && landing(subject.target) === at + 1) {
      return [];
    }
    return subject.kind === 'given'
      ? [subject]
      : [renumbered(instructionSchema, subject, { label: landing })];
  });
}
