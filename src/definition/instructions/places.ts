/**
 * Places, cells and references (spec §7.3, §6.4, §5.4), and the per-call and per-instance
 * variables the runtime keeps (§7.1).
 *
 * - **A place says how it is reached.** Its root is a value in a register, the value in the cell a
 *   register holds (a variable passed by `&` or captured, a transient, the struct behind a shared
 *   struct's handle), or the place a reference register refers to. Its path steps into a tuple's
 *   element, a struct's field or a known variant's field, each a step of its own kind.
 * - **An `Array`'s or a `Map`'s element is a step** too (proposal 25B, rule 7), by the key a
 *   register holds; which of the two its container is, the type table says, so the step doesn't.
 *   Following a path never runs code, but a key no element stands at panics, as indexing does.
 * - **A lend** is a reference whose path steps into an element, a slot its container can move or
 *   remove: it holds every container on its path until `endLend`, which panics where the place
 *   changed under it (docs/arch/definition.md, "Places"). Lends end innermost first, and none is
 *   open at a wait. Any other `&` is a plain `reference`.
 * - **Writes are in place when unique.** `store` changes each value along its path where nothing
 *   else holds it, and copies it from there down where something does (ir-first design, decision
 *   5); derived data cached for a value changed in place is forgotten with it.
 * - **References** are values of a `&` parameter's register, referring into a cell or through
 *   another reference; a plain register's value is never referred to.
 */

import { z } from 'zod';
import { fieldIndex, label, register, variantIndex } from '../operands.ts';
import { orSlot, slotRead } from '../tables/dictionaries.ts';
import { defineInstruction } from './define-instruction.ts';

const root = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('register'), register }),
  z.strictObject({ kind: z.literal('cell'), register }),
  z.strictObject({ kind: z.literal('reference'), register }),
]);

const step = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tuple'), index: fieldIndex }),
  z.strictObject({ kind: z.literal('field'), field: orSlot(fieldIndex) }),
  z.strictObject({ kind: z.literal('variant'), variant: variantIndex, field: fieldIndex }),
  z.strictObject({ kind: z.literal('element'), key: register }),
]);

export type PlaceStep = z.output<typeof step>;

const place = z.strictObject({ root, path: z.array(step) });

export type Place = z.output<typeof place>;

/**
 * A new cell holding `value`, moved in; `dst`'s type is the cell's or the shared struct's, or
 * `type` reads it, as `struct`'s.
 */
const newCell = defineInstruction('newCell', {
  dst: register,
  value: register,
  type: slotRead.optional(),
});

/**
 * `dst` another holder of the value at `place`, or, a borrowed register, a borrow of it, valid
 * while that value stays as it was: lowering loads into an owned register where anything may
 * change it before the borrow's last use (checker/surface/flow/held-reads.ts).
 */
const load = defineInstruction('load', { dst: register, place });

/** Moves `value` into `place`, letting go of what the place held. */
const store = defineInstruction('store', { place, value: register });

/** `dst`, a reference register, refers to `place`, rooted at a cell or a reference. */
const reference = defineInstruction('reference', { dst: register, place });

/**
 * `into`, a reference register, refers to `place`, rooted at a cell or a reference, whose path
 * steps into an element: its path opened down to the place, a key no element stands at panicking,
 * and every container on it held until `endLend`.
 */
const lend = defineInstruction('lend', { into: register, place });

/**
 * Ends the lend `reference` holds: panics unless the live path from its root still reaches each
 * container it holds, then lets go of them.
 */
const endLend = defineInstruction('endLend', { reference: register });

/**
 * `dst`, a cell register of a transient (§7.1), borrows the cell of the nearest call this one is
 * nested in that runs the same function and has made one, and jumps to `target`; where none has,
 * on to the initializer, which makes it with `newCell` into `dst`, shared from then on with the
 * calls nested in this one until it returns. Calls share it by its `key`, what the variable is
 * (compiler/lowering/functions/code/keep-keys.ts), so a snapshot names it alike in every build.
 */
const transient = defineInstruction('transient', { dst: register, target: label, key: z.string() });

/**
 * `dst` another holder of the instance's value of the context constant `name`, its qualified name
 * (§7.1), and a jump to `target`, once the instance has made one; while it hasn't, on to make it.
 */
const contextConstant = defineInstruction('contextConstant', {
  dst: register,
  name: z.string(),
  target: label,
});

/** Makes a copy of `value` the instance's value of the context constant `name`, kept from now on. */
const makeContextConstant = defineInstruction('makeContextConstant', {
  name: z.string(),
  value: register,
});

export const placeInstructions = [
  newCell,
  load,
  store,
  reference,
  lend,
  endLend,
  transient,
  contextConstant,
  makeContextConstant,
] as const;
