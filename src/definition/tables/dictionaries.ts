/**
 * Dictionaries (docs/arch/definition.md, "Generics"): what one instantiation of a shared entry
 * reads where instantiations differ. Lowering compiles every instance, then folds the instances of
 * one function whose code differs only in such operands into one shared entry
 * (compiler/lowering/tables/folding/); each folded instance becomes that entry and a dictionary.
 *
 * - **A table of its own, referred to by index**, never a value nested in a constant: instances
 *   reach each other in cycles (a recursive type's codec calls itself through another), which a
 *   value can't hold, and every reference a dictionary makes is walked as the schema declares it.
 * - **Carried by a closure** (`ClosureOf.dictionary`), in the slot the calling convention already
 *   passes, so a call of an instance stays a direct call of its shared entry.
 * - **An item is what one slot reads**, of the kind the instruction reading it expects: a type a
 *   value is built as, a variant built, a switch's target per variant, where a value goes in a
 *   union, a constant, or an instance a call or closure names.
 */

import { z } from 'zod';
import { variantIndex } from '../operands.ts';
import { constantId, dictionaryId, functionId, indexSchema, typeId } from '../table-ids.ts';
import { placement } from './placement.ts';

/**
 * An instance: an entry, and the dictionary its closure carries where the entry is shared; what a
 * table refers to an instance by (a start's encoder, a type's `dispose` and encoder).
 */
export const instanceReference = z.strictObject({
  function: functionId,
  dictionary: dictionaryId.optional(),
});

export type InstanceReference = z.output<typeof instanceReference>;

/** What one slot of a dictionary holds, by the kind the instruction reading it expects. */
const item = z.discriminatedUnion('kind', [
  /** The type a `struct`, `variant` or `newCell` builds. */
  z.strictObject({ kind: z.literal('type'), type: typeId }),
  /** The variant a `variant` builds. */
  z.strictObject({ kind: z.literal('variant'), variant: variantIndex }),
  /** For each variant of a `switch`'s value's enum, its position in the switch's targets. */
  z.strictObject({ kind: z.literal('targets'), targets: z.array(indexSchema()) }),
  /** Where an `intoUnion` puts its value. */
  z.strictObject({ kind: z.literal('placement'), placement }),
  z.strictObject({ kind: z.literal('constant'), constant: constantId }),
  /** The instance a call or a closure names. */
  z.strictObject({ kind: z.literal('instance'), ...instanceReference.shape }),
]);

export type DictionaryItem = z.output<typeof item>;

/** An item of the dictionary the running entry's closure carries, by its position. */
const slot = indexSchema();

/** An operand an instruction reads from the running entry's dictionary, where instances differ. */
export const slotRead = z.strictObject({ slot });

export type SlotRead = z.output<typeof slotRead>;

/**
 * The dictionary a closure of a shared entry carries: a fixed one, the one an `instance` item of
 * the running entry's dictionary names, or the running entry's own.
 */
const dictionaryOperand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), dictionary: dictionaryId }),
  z.strictObject({ kind: z.literal('slot'), slot }),
  z.strictObject({ kind: z.literal('own') }),
]);

export type DictionaryOperand = z.output<typeof dictionaryOperand>;

/** An entry an instruction names, with the dictionary of its instance where it is shared. */
const entryOperand = z.strictObject({
  kind: z.literal('function'),
  function: functionId,
  dictionary: dictionaryOperand.optional(),
});

/** The instance an `instance` item of the running entry's dictionary names. */
const slotOperand = z.strictObject({ kind: z.literal('slot'), slot });

/**
 * The instance a call or a closure names: an entry, or a slot's where the instances of the running
 * entry name different entries.
 */
export const instanceOperand = z.discriminatedUnion('kind', [entryOperand, slotOperand]);

export type InstanceOperand = z.output<typeof instanceOperand>;

/** One instantiation of the shared code entry `function`: what each of its slots reads. */
export const dictionary = z.strictObject({ function: functionId, items: z.array(item) });

export type Dictionary = z.output<typeof dictionary>;
