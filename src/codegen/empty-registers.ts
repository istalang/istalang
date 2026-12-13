/**
 * Which registers a let-go finds empty (`emptyBefore`), for a backend to skip: most let-gos at a
 * scope's end are of registers a move at their last use emptied already.
 *
 * - **The verifier's effects** (../definition/validation/ownership.ts `effectOf`), over a lattice
 *   of its own: whether a register may own, joined by union. The verifier's full states cost a
 *   build several times what emitting it does, and nothing on a build's path validates first, so
 *   none are at hand to reuse.
 * - **Sound only if no stricter than the verifier:** a register called empty where some path still
 *   owns it would leak its holder silently. The corpus sweep holds it to the verifier's states
 *   (../definition/validation/ownership.ts `mayOwnBefore`).
 * - A write that jumps when it finds a value owns it only where it jumps to, as the verifier says.
 */

import type { Register } from '../definition/operands.ts';
import { type CodeFunction, ownsParameters } from '../definition/tables/functions.ts';
import { forwardAnalysis, owningIn } from '../definition/validation/forward.ts';
import { effectOf } from '../definition/validation/ownership.ts';

/**
 * Whether instruction `at` of `code` finds `register` owning nothing on every path reaching it:
 * never written, let go of, moved out of or ended, so letting go of it there does nothing, and a
 * backend needn't (codegen/instructions/holders.ts). Never, for an instruction no path reaches.
 */
export function emptyBefore(code: CodeFunction): (at: number, register: Register) => boolean {
  const tracked = owningIn(code);
  const handedOver = ownsParameters(code);
  const owningAlso = (before: readonly boolean[], registers: readonly Register[]) => {
    const after = [...before];
    for (const register of registers) {
      after[register] = true;
    }
    return after;
  };
  const { states } = forwardAnalysis<readonly boolean[]>(
    code,
    code.registers.map((_, register) => handedOver[register] === true),
    {
      judge: (subject, before) => {
        const { moved: movedOut, letGo, owned: written, taken } = effectOf(code, subject);
        const after = owningAlso(before, written);
        for (const register of [...movedOut, ...letGo]) {
          after[register] = written.includes(register);
        }
        const jump =
          taken === undefined
            ? undefined
            : { after: owningAlso(before, taken.owned), to: taken.to };
        return { after, found: [], taken: jump };
      },
      join: (known, arriving) => {
        let merged: boolean[] | undefined;
        arriving.forEach((may, register) => {
          if (may && known[register] !== true) {
            merged ??= [...known];
            merged[register] = true;
          }
        });
        return { state: merged ?? known };
      },
    },
  );
  return (at, register) => {
    const state = states[at];
    return state !== undefined && state[register] !== true && tracked(register);
  };
}
