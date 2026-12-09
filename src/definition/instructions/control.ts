/**
 * Control flow inside one function.
 *
 * `if`, `while`, `for`, `match`, `and`/`or`, `?.`, `??` and `?` lower to jumps and branches; a
 * branching expression writes its value to a register the lowering chose. Jumping never lets go of
 * anything: leaving a block early is a `letGo` before the jump (./lifetimes.ts).
 */

import { z } from 'zod';
import { label, register } from '../operands.ts';
import { slotRead } from '../tables/dictionaries.ts';
import { defineInstruction } from './define-instruction.ts';

const jump = defineInstruction('jump', { target: label });

const branch = defineInstruction('branch', {
  condition: register,
  whenTrue: label,
  whenFalse: label,
});

/**
 * Jumps by the variant of an enum value: `targets[i]` handles variant i, `otherwise` every variant
 * past the targets, so a test for one variant needn't list the rest. Where `order` is set, a
 * `targets` item of the running entry's dictionary gives each variant's position in `targets`
 * (a shared entry's instances order their enums' variants apart).
 */
const switchVariant = defineInstruction('switch', {
  value: register,
  targets: z.array(label),
  otherwise: label.optional(),
  order: slotRead.optional(),
});

/**
 * Ends the call, giving `value`, moved out, and letting go of `releasing`, every other register
 * still owning something (./lifetimes.ts), as one exit's let-gos: what loses its last holder there
 * is disposed together, newest first (§16). A call stopping as it is disposed returns into no
 * future, so `value` is let go of with them.
 */
const returnValue = defineInstruction('return', {
  value: register,
  releasing: z.array(register),
});

/** Where no path goes on: past a call giving `Never` (§4.1), such as a `panic`. */
const unreachable = defineInstruction('unreachable', {});

export const controlInstructions = [jump, branch, switchVariant, returnValue, unreachable] as const;
