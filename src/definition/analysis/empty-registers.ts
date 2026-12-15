/**
 * Which registers each instruction may find owning (`mayOwning`), and so which a let-go finds empty
 * (`emptyBefore`), for the optimizer to drop
 * (compiler/optimizer/transformations/exact-releases.ts): most let-gos lowering writes at a scope's
 * end are of registers a move at their last use emptied already.
 *
 * - **The verifier's effects** (../instructions/effects.ts `effectOf`), as a per-register flag
 *   (./forward.ts `mayFlagged`): whether a register may own, joined by union. The verifier's full states cost a
 *   build several times what emitting it does, and nothing on a build's path validates first, so
 *   none are at hand to reuse.
 * - **Sound only if no stricter than the verifier:** a register called empty where some path still
 *   owns it would leak its holder silently. The corpus sweep holds it to the verifier's states
 *   (../validation/ownership.ts `mayOwnBefore`).
 * - A write that jumps when it finds a value owns it only where it jumps to, as the verifier says.
 * - **The lattice follows every register,** whatever its lifetime: a written plain register "may
 *   own" in it. What owns is `owningIn`'s (./forward.ts), which `emptyBefore` takes and every other
 *   reader of `mayOwning` filters by.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { effectOf } from '../instructions/effects.ts';
import type { Register } from '../operands.ts';
import { type CodeFunction, ownsParameters } from '../tables/functions.ts';
import { mayFlagged } from './forward.ts';

const statesOf = new WeakMap<CodeFunction, readonly (readonly boolean[] | undefined)[]>();

/**
 * Whether each register may own its value where each instruction of `code` runs, by position: on
 * some path reaching it, written and not since let go of, moved out of or ended; none for an
 * instruction no path reaches.
 */
export function mayOwning(code: CodeFunction): readonly (readonly boolean[] | undefined)[] {
  return memo(statesOf, code, () => {
    const handedOver = ownsParameters(code);
    return mayFlagged(
      code,
      code.registers.map((_, register) => handedOver[register] === true),
      (subject) => {
        const { moved, letGo, owned, taken } = effectOf(code, subject);
        return {
          clear: [...moved, ...letGo],
          set: owned,
          taken: taken === undefined ? undefined : { set: taken.owned, to: taken.to },
        };
      },
    ).states;
  });
}

/**
 * Whether instruction `at` of `code` finds `register`, one `owning` says owns its value
 * (./forward.ts `owningIn`), owning nothing on every path reaching it: never written, let go of,
 * moved out of or ended, so letting go of it there does nothing, and the optimizer drops it. Never, for an instruction no path reaches or a register that
 * owns nothing, which no let-go may name.
 */
export function emptyBefore(
  code: CodeFunction,
  owning: (register: Register) => boolean,
): (at: number, register: Register) => boolean {
  const states = mayOwning(code);
  return (at, register) => {
    const state = states[at];
    return state !== undefined && state[register] !== true && owning(register);
  };
}
