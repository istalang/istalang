/**
 * What the run keeps of an entry that starts an execution (run-tables.ts): its registers, which a
 * frame record is made of; and an ista one's `park`s and transients, by which a snapshot is written
 * and read. Never its instructions, which the compiled code holds; and none of the latter of a live
 * one, whose frame no snapshot keeps.
 */

import { z } from 'zod';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type Label, label, register } from '../operands.ts';
import { type CodeFunction, codeFunction, transientKeysOf } from '../tables/functions.ts';

/** A `park` a frame stands at (../instructions/suspension.ts), by its label. */
export const runPark = z.strictObject({
  at: label,
  waypoint: z.string().optional(),
  site: z.string(),
  keeps: z.array(z.strictObject({ register, key: z.string() })),
});

export type RunPark = z.output<typeof runPark>;

export const frame = codeFunction.pick({ parameters: true, registers: true }).extend({
  mode: codeFunction.shape.mode.exclude(['simple']),
  /** An ista entry's `park`s, in order; none for a live one, whose frame no snapshot keeps. */
  parks: z.array(runPark),
  /** An ista entry's transients: the register of each one's cell, and its key. */
  transients: z.array(z.strictObject({ register, key: z.string() })),
});

/** What the run keeps of an entry that starts an execution. */
export type RunFrame = z.output<typeof frame>;

/** The `park` a frame of `entry` stands at, by its label; undefined where none stands. */
export function parkOf(entry: RunFrame, at: Label): RunPark | undefined {
  return entry.parks.find((park) => park.at === at);
}

export function projectedFrame(entry: CodeFunction): RunFrame {
  const { mode, parameters, registers, instructions } = entry;
  if (mode === 'simple') {
    return unreachable('A plain entry has no frame.');
  }
  const persisted = mode === 'ista';
  const parks = instructions.flatMap((each, at): RunPark[] => {
    if (!persisted || each.kind !== 'park') {
      return [];
    }
    const { waypoint, site, keeps } = each;
    return [{ at, ...(waypoint === undefined ? {} : { waypoint }), site, keeps }];
  });
  const transients = [...(persisted ? transientKeysOf(entry) : [])].map(([register_, key]) => ({
    register: register_,
    key,
  }));
  return { mode, parameters, registers, parks, transients };
}
