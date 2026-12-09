/**
 * Calls, and what a code entry knows of the call running it.
 *
 * - **One call path.** Every call targets a function-table entry, directly or through a function
 *   value, externs included (../tables/functions.ts): rebinding, traces and extern results are seen
 *   in one place.
 * - **Arguments are borrowed.** The callee holds none of them unless it copies one; a `&` argument
 *   is a reference register (./places.ts). A parameter the call leaves out is `omitted`, which the
 *   callee's prologue computes. A `whenGiven` argument reads its value register only when its
 *   condition holds. Its producer may leave that register empty on the absent path.
 * - **An async callee starts an execution** of its own right away, and `dst` owns the future it
 *   gives (§6.1); the instruction is the same, the callee's entry saying which it is.
 * - **Rebinding** (§18) is asked only in a Definition built to run tests: `rebound` stands where a
 *   function's body begins, past its prologue, and hands the call over to the function bound to
 *   its slot, if any (run/instances/slots.ts; docs/arch/definition.md, "Frames").
 */

import { z } from 'zod';
import { label, register } from '../operands.ts';
import { functionId } from '../table-ids.ts';
import { dictionaryOperand, slotRead } from '../tables/dictionaries.ts';
import { defineInstruction } from './define-instruction.ts';

/**
 * An entry, given the dictionary of the instance called where it is shared; a function value; or
 * the instance an `instance` item of the running entry's dictionary names, where its instances
 * call different entries.
 */
const callee = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('function'),
    function: functionId,
    dictionary: dictionaryOperand.optional(),
  }),
  z.strictObject({ kind: z.literal('value'), register }),
  z.strictObject({ kind: z.literal('slot'), ...slotRead.shape }),
]);

export type Callee = z.output<typeof callee>;

const argument = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('value'), register }),
  z.strictObject({ kind: z.literal('omitted') }),
  z.strictObject({ kind: z.literal('whenGiven'), condition: register, register }),
]);

export type Argument = z.output<typeof argument>;

const call = defineInstruction('call', {
  dst: register,
  callee,
  arguments: z.array(argument),
});

/** The running execution's call, borrowed: the handle its waits belong to (§15.2). */
const currentCall = defineInstruction('currentCall', { dst: register });

/** Jumps to `target` when the call gave `parameter`; else on to compute its default. */
const given = defineInstruction('given', { parameter: register, target: label });

/**
 * Where a function is bound to the running function's slot (§18), its result for `arguments`,
 * every parameter's value once the prologue computed its default, in `dst`, and a jump to
 * `landing`, which lets go of what the frame owns and returns it; else on to the body.
 */
const rebound = defineInstruction('rebound', {
  dst: register,
  arguments: z.array(register),
  landing: label,
});

export const callInstructions = [call, currentCall, given, rebound] as const;
