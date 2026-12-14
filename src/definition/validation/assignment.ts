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
 * - **A let-go reads nothing:** letting go of a register never written does nothing.
 * - A write that jumps when it finds a value (`taken`) writes only on its jump.
 */

import { forwardAnalysis } from '../analysis/forward.ts';
import { effectOf } from '../instructions/effects.ts';
import { type Instruction, operandsOf } from '../instructions/instruction.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** Whether each register may hold a value where control reaches: written on some path. */
type Written = readonly boolean[];

/** Every read of `code` no path reaching it wrote the register for, each naming the instruction. */
export function assignmentIssues(code: CodeFunction): readonly string[] {
  const given = code.parameters.length + code.captures;
  return forwardAnalysis<Written>(
    code,
    code.registers.map((_, register) => register < given),
    {
      judge: (subject, before) => judged(code, subject, before),
      join: (known, arriving) =>
        arriving.some((written, register) => written && known[register] !== true)
          ? { state: known.map((written, register) => written || arriving[register] === true) }
          : { state: known },
    },
  ).issues;
}

function judged(code: CodeFunction, subject: Instruction, before: Written) {
  const { read, written } = operandsOf(subject);
  const { letGo, taken } = effectOf(code, subject);
  const found = read
    .filter((register) => !(letGo.includes(register) || before[register] === true))
    .map((register) => `reads register ${String(register)}, written on no path.`);
  const writing = (registers: readonly number[]) => {
    const after = [...before];
    for (const register of registers) {
      after[register] = true;
    }
    return after;
  };
  const conditional = taken?.owned ?? [];
  return {
    after: writing(written.filter((register) => !conditional.includes(register))),
    found,
    taken: taken === undefined ? undefined : { after: writing(written), to: taken.to },
  };
}
