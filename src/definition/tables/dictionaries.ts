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
 * - **An operand instances differ in** is its fixed form or a tagged slot read (`orSlot`), told
 *   apart by `isSlot` alone.
 * - **An item is what one slot reads**, of the kind the instruction reading it expects: a type a
 *   value is built as, a variant built, a switch's target per variant, where a value goes in a
 *   union, a constant, a field read or written, or an instance a call or closure names.
 * - **A field loop run at run time** (definition.md, "Field loops") reads what its passes differ in
 *   from a `passes` item, one item per pass, at the pass its counter register holds; an entry's own
 *   such items are its dictionary's first.
 */

import { z } from 'zod';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { unionBranches } from '../formats/avro/branches.ts';
import { fieldIndex, register, variantIndex } from '../operands.ts';
import { constantId, type FunctionId, functionId, indexSchema, typeId } from '../table-ids.ts';
import {
  type InstanceReference,
  instanceReference,
  namedInstanceReference,
} from './instance-reference.ts';
import { placement } from './placement.ts';
import { typeReference } from './types.ts';

/** What an instruction reads of one slot, for one instance or one pass, by the kind it expects. */
const passItem = [
  /** The type a `struct`, `blankStruct`, `variant` or `newCell` builds. */
  z.strictObject({ kind: z.literal('type'), type: typeId }),
  /** The variant a `variant` builds. */
  z.strictObject({ kind: z.literal('variant'), variant: variantIndex }),
  /** For each variant of a `switch`'s value's enum, its position in the switch's targets. */
  z.strictObject({ kind: z.literal('targets'), targets: z.array(indexSchema()) }),
  /** Where an `intoUnion` puts its value. */
  z.strictObject({ kind: z.literal('placement'), placement }),
  z.strictObject({ kind: z.literal('constant'), constant: constantId }),
  /** The field a `structField` reads, or a place's step steps into. */
  z.strictObject({ kind: z.literal('field'), field: fieldIndex }),
  /** The instance a call or a closure names. */
  z.strictObject({ kind: z.literal('instance'), instance: instanceReference }),
] as const;

/**
 * What one slot of a dictionary holds: an item, a field loop's item for each of its passes, or a type
 * the signature of an extern its instances share names (functions.ts `signatureType`).
 */
const dictionaryItem = z.discriminatedUnion('kind', [
  ...passItem,
  z.strictObject({ kind: z.literal('signatureType'), type: typeReference }),
  z.strictObject({
    kind: z.literal('passes'),
    items: z.array(z.discriminatedUnion('kind', [...passItem])),
  }),
]);

export type DictionaryItem = z.output<typeof dictionaryItem>;

/** An item of the dictionary the running entry's closure carries, by its position. */
const slot = indexSchema();

/**
 * An operand an instruction reads from the running entry's dictionary, where instances differ; of
 * a `passes` item, the item of the pass the register `pass` counts. Tagged, so every operand that
 * may read a slot tells it apart one way, whatever its fixed form (`orSlot`).
 */
export const slotRead = z.strictObject({
  kind: z.literal('slot'),
  slot,
  pass: register.optional(),
});

export type SlotRead = z.output<typeof slotRead>;

/**
 * An operand instances may differ in: `fixed`'s value, or a slot read where they do. A fixed form
 * tagged `slot` too would be read as a slot (`isSlot`), so it is refused here, as the schema is made.
 */
export function orSlot<Fixed extends z.ZodType>(fixed: Fixed) {
  const branches = unionBranches(fixed, () => undefined, undefined);
  if (branches.some(({ tags }) => tags.get('kind') === 'slot')) {
    throw new TypeError("A fixed operand can't be tagged `slot`, which a slot read is.");
  }
  return z.union([fixed, slotRead]);
}

/** Whether `operand` reads a slot: the one test of every operand `orSlot` declares. */
export function isSlot<Fixed>(operand: Fixed | SlotRead): operand is SlotRead {
  return (
    typeof operand === 'object' &&
    operand !== null &&
    'kind' in operand &&
    (operand as { readonly kind: unknown }).kind === 'slot'
  );
}

/**
 * The instance a call names: one the tables could name, the running one (`own`, a shared entry
 * calling itself as each of its instances), or a slot's where the instances of the running entry
 * name different ones.
 */
export const instanceOperand = instanceOperandOf(instanceReference);

/** The instance a closure is made of, as a call names one, but named, not called (../references.ts). */
export const namedInstanceOperand = instanceOperandOf(namedInstanceReference);

function instanceOperandOf(reference: typeof instanceReference | typeof namedInstanceReference) {
  return orSlot(
    z.discriminatedUnion('kind', [
      ...reference.options,
      z.strictObject({ kind: z.literal('own') }),
    ]),
  );
}

export type InstanceOperand = z.output<typeof instanceOperand>;

/** One instantiation of the shared code entry `function`: what each of its slots reads. */
export const dictionary = z.strictObject({ function: functionId, items: z.array(dictionaryItem) });

export type Dictionary = z.output<typeof dictionary>;

/** The entry `instance` runs: its own, or the one its dictionary is of. */
export function instanceEntry(
  dictionaries: readonly Dictionary[],
  instance: InstanceReference,
): FunctionId {
  if (instance.kind === 'entry') {
    return instance.function;
  }
  const { function: entry } =
    dictionaries[instance.dictionary] ??
    unreachable(`No dictionary ${String(instance.dictionary)}.`);
  return entry;
}
