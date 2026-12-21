/**
 * What a frame parked at a `park` keeps (docs/arch/definition.md, "Frames"): the registers its code
 * goes on to need, which a snapshot writes and nothing else. Lowering lists them on each `park` as
 * its `keeps`, and validation holds every Definition, optimized or not, to them.
 *
 * - **Liveness, with a let-go of an empty register counting for nothing.** A stop landing lets go
 *   of every register lowering wrote, most of them emptied by a move long before; the optimizer
 *   drops those let-gos (compiler/optimizer/transformations/exact-releases.ts), so counting them
 *   would keep, in a debug build alone, registers no path leaves holding anything. With them left
 *   out, a debug and a release build of one program keep the same values at every park.
 * - A `park`'s own `dst` is what resuming writes, so it is never kept.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import { effectOf, writtenGoingOn } from '../instructions/effects.ts';
import { operandsOf } from '../instructions/instruction.ts';
import type { Label, Register } from '../operands.ts';
import { type CodeFunction, parkAt } from '../tables/functions.ts';
import { mayOwning } from './empty-registers.ts';
import { liveBefore } from './liveness.ts';
import { liveAfterIn } from './register-facts.ts';

/**
 * The registers a frame standing at `label` of `entry` keeps, its `park`'s `keeps` in their order,
 * which a snapshot writes and reads back; undefined where no `park` stands there.
 */
export function keepsAt(
  entry: Pick<CodeFunction, 'instructions'>,
  label: Label,
): readonly Register[] | undefined {
  return parkAt(entry, label)?.keeps.map(({ register }) => register);
}

const keptOf = new WeakMap<CodeFunction, (at: number) => readonly Register[]>();

/** The registers a frame parked at the `park` at `at` keeps, ascending (the banner). */
export function keptAt(code: CodeFunction): (at: number) => readonly Register[] {
  return memo(keptOf, code, () => {
    const owning = mayOwning(code);
    const at = (position: number) =>
      code.instructions[position] ?? { kind: 'unreachable' as const };
    const liveAfter = liveAfterIn(
      code,
      liveBefore(code, {
        reads: (position) => {
          const subject = at(position);
          const { letGo } = effectOf(code, subject);
          const empty = (register: Register) =>
            letGo.includes(register) && owning[position]?.[register] !== true;
          return operandsOf(subject).read.filter((register) => !empty(register));
        },
        writes: (position) => writtenGoingOn(code, at(position)),
      }),
    );
    return (position) => {
      const subject = at(position);
      const resumed = subject.kind === 'park' ? subject.dst : undefined;
      return [...liveAfter(position)]
        .filter((register) => register !== resumed)
        .toSorted((first, second) => first - second);
    };
  });
}
