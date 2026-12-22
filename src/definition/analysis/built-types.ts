/**
 * What an instruction building a value builds: its named type, and of a cell the shared struct whose
 * value it holds, as folding shares it, codegen writes it and validation holds it to.
 */

import type { InstructionOf } from '../instructions/instruction.ts';
import type { TypeId } from '../table-ids.ts';
import { isSlot, type SlotRead } from '../tables/dictionaries.ts';
import type { CodeFunction } from '../tables/functions.ts';
import type { RunType } from '../tables/types.ts';

/**
 * An instruction building a struct (a blank one too), a variant (`intoUnion` one too) or a cell in
 * `dst`, its type read from `type` if shared.
 */
export type Building = InstructionOf<
  'struct' | 'blankStruct' | 'variant' | 'intoUnion' | 'newCell'
>;

/**
 * The named type `building` builds a value of: the slot it reads in a shared entry, else its
 * register's type; undefined where that names no entry.
 */
export function builtTypeOf(
  entry: Pick<CodeFunction, 'registers'>,
  { dst, type }: Building,
): TypeId | SlotRead | undefined {
  if (type !== undefined) {
    return type;
  }
  const held = entry.registers[dst]?.type;
  return held?.kind === 'named' ? held.type : undefined;
}

/**
 * The shared struct of `types` the cell `building` makes in `entry` is the value of, by its type or
 * the slot saying which, as its cell states it; undefined for a variable's cell.
 */
export function sharedStructBuilt(
  types: readonly RunType[],
  entry: Pick<CodeFunction, 'registers'>,
  building: Building,
): TypeId | SlotRead | undefined {
  const type = builtTypeOf(entry, building);
  return type !== undefined && (isSlot(type) || types[type]?.kind === 'shared') ? type : undefined;
}
