/**
 * The assignment verifier: no instruction reads a register that no path reaching it wrote, whatever
 * the register's lifetime, so code reading a register before anything gives it a value is refused,
 * not run on whatever the backend leaves there. A rule of its own beside ownership (ownership.ts),
 * which follows only the registers that own their values (../analysis/forward.ts `owningIn`): a
 * plain register's reads are checked here alone.
 *
 * - **Written on some path, not every path.** A register a test told the paths apart for may be
 *   read where it was written, as a pattern's binding is read where it matched, so a read needs one
 *   path reaching it that wrote the register (a join is their union).
 * - **At the entry,** its parameters and captures hold values: the call and the closure gave them.
 * - **A let-go reads nothing:** letting go of a register never written does nothing; nor does a
 *   `park` keeping one, whose frame saves it as it stands.
 * - A write that jumps when it finds a value (`taken`) writes only on its jump.
 */

import { mayFlagged } from '../analysis/forward.ts';
import { effectOf, writtenGoingOn } from '../instructions/effects.ts';
import { operandsOf } from '../instructions/instruction.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** Every read of `code` no path reaching it wrote the register for, each naming the instruction. */
export function assignmentIssues(code: CodeFunction): readonly string[] {
  const given = code.parameters.length + code.captures.length;
  return mayFlagged(
    code,
    code.registers.map((_, register) => register < given),
    (subject, before) => {
      const { read, written } = operandsOf(subject);
      const { letGo, kept, taken } = effectOf(code, subject);
      return {
        set: writtenGoingOn(code, subject),
        taken: taken === undefined ? undefined : { set: written, to: taken.to },
        found: read
          .filter(
            (register) =>
              !(letGo.includes(register) || kept.includes(register) || before[register] === true),
          )
          .map((register) => `reads register ${String(register)}, written on no path.`),
      };
    },
  ).issues;
}
