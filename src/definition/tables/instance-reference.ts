/**
 * The instance reference (docs/arch/definition.md, "Generics"): what every table, runtime state and
 * snapshot holds for an instance. A module of its own, beneath both the type table, whose entries
 * name instances, and the dictionaries, whose items name types, so neither imports the other.
 */

import { z } from 'zod';
import { dictionaryId, functionId } from '../table-ids.ts';

/**
 * An instance: an entry, and the dictionary its closure carries where the entry is shared; what a
 * table refers to an instance by (a start's encoder, a type's `dispose` and encoder).
 */
export const instanceReference = z.strictObject({
  function: functionId,
  dictionary: dictionaryId.optional(),
});

export type InstanceReference = z.output<typeof instanceReference>;
