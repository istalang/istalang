/**
 * The operands frames and instructions carry.
 *
 * Everything is an index, under the one rule table-ids.ts gives (with the references into the
 * Definition's tables and the snapshot's heap):
 * - a register into its frame
 * - a label into its function's instructions
 * - a field or variant into its type's lists
 * - an offset into a module's source
 * Indexes keep the JSON small, and they make a frame's position in the code a single number
 * (docs/arch/definition.md, "Frames"); the names exist for readability.
 */

import type { z } from 'zod';
import { indexSchema } from './table-ids.ts';

const index = indexSchema();

export const register = index;
export const label = index;
export const fieldIndex = index;
export const variantIndex = index;

/** A UTF-16 offset into a module's source. */
export const offset = index;

/** A size: registers in a frame, captures in a closure. */
export const count = index;

export type Register = z.output<typeof register>;
export type Label = z.output<typeof label>;
