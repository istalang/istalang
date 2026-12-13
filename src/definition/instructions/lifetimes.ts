/**
 * Letting go (spec §7.1, §16; docs/arch/definition.md, "Holders").
 *
 * Lowering decides every point a register lets go of what it owns: a block's end on every exit
 * path, a statement's end for its temporaries, `drop x`, overwriting a variable, a `return` for
 * everything still owned, a `park`'s stop landing, a `select`'s losing cases where the winner
 * resumes. Holding is the other half: `copy` makes a holder, a construction or `store` moves one in
 * (./data.ts, ./places.ts), and a borrowed register holds nothing.
 *
 * Letting go empties each register; letting go of an empty one does nothing. What lost its last
 * holder is disposed then, values losing it together newest first.
 *
 * A variable whose type reaches no disposable, or a read's copy holding its value, lets go at its last
 * use (proposal 25B, rule 3), a let-go marked `lastUse`: nothing reads the register after it, on any path, until something writes it
 * again, and its type may reach no disposable, since a disposable's guard holds to its block's end.
 * The verifier checks both (../validation/ownership.ts).
 */

import { z } from 'zod';
import { register } from '../operands.ts';
import { defineInstruction } from './define-instruction.ts';

const letGo = defineInstruction('letGo', {
  registers: z.array(register).min(1),
  lastUse: z.literal(true).optional(),
});

export const lifetimeInstructions = [letGo] as const;
