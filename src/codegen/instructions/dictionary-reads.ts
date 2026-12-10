/**
 * What an instruction's code reads of a dictionary (../dictionaries.ts makes the tables, `I` and
 * `D`): a slot's item from the running entry's dictionary `d`, and the instance an operand names, a
 * fixed instance's closure from `I`, a slot's from `d`, the running entry's own from `cl`.
 *
 * - **The entry an instance runs** is derived, never stored beside its dictionary: a dictionary's
 *   own, the running entry for `own`, and for a slot the one entry every instance its items name
 *   runs, where there is one, so a call through it stays a direct call.
 */

import type { FunctionId } from '../../definition/table-ids.ts';
import {
  type Dictionary,
  type InstanceOperand,
  instanceEntry,
  isSlot,
  type SlotRead,
} from '../../definition/tables/dictionaries.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { register } from '../literal.ts';

/** What reading an instance operand in an entry takes: the entry's index and the dictionaries. */
export interface InstanceScope {
  readonly index: number;
  readonly dictionaries: readonly Dictionary[];
}

/**
 * The instance an operand names, as code reads it: the entry it runs where code knows it, its
 * closure, and its dictionary where its entry is shared.
 */
export interface InstanceRead {
  readonly entry: number | undefined;
  readonly closure: string;
  readonly dictionary: string | undefined;
}

export function instanceRead(scope: InstanceScope, operand: InstanceOperand): InstanceRead {
  switch (operand.kind) {
    case 'entry':
      return { entry: operand.function, closure: 'undefined', dictionary: undefined };
    case 'instance': {
      const dictionary = String(operand.dictionary);
      const entry = instanceEntry(scope.dictionaries, operand);
      return { entry, closure: `I[${dictionary}]`, dictionary };
    }
    case 'own':
      return { entry: scope.index, closure: 'cl', dictionary: 'cl.dictionary' };
    case 'slot': {
      const closure = slotRead(operand);
      const entry = slotEntryOf(scope.dictionaries, scope.index, operand.slot);
      return { entry, closure, dictionary: `${closure}.dictionary` };
    }
    default: {
      const unhandled: never = operand;
      return unhandled;
    }
  }
}

/** A closure of the instance `operand` names, carrying the registers `captures` spells. */
export function closureLiteral(
  scope: InstanceScope,
  operand: InstanceOperand,
  captures: string,
): string {
  const { entry, closure, dictionary } = instanceRead(scope, operand);
  const carried = dictionary === undefined ? '' : `, ${dictionary}`;
  return `closure(${entry ?? `${closure}.function`}, [${captures}]${carried})`;
}

/** `operand` as code reads it: its fixed form as `fixed` spells it, or its slot's item. */
export function operandRead<Fixed>(
  operand: Fixed | SlotRead,
  fixed: (operand: Fixed) => string,
): string {
  return isSlot(operand) ? slotRead(operand) : fixed(operand);
}

/** The item slot `read` of the running entry's dictionary holds, at the pass its counter holds. */
export function slotRead({ slot, pass }: SlotRead): string {
  return pass === undefined ? `d[${slot}]` : `d[${slot}][${register(pass)}]`;
}

/**
 * The one entry the instances at `slot` of `entry`'s dictionaries run, a pass's each, where they all
 * run one, so a call through the slot calls it directly; undefined where they differ.
 */
function slotEntryOf(
  dictionaries: readonly Dictionary[],
  entry: FunctionId,
  slot: number,
): FunctionId | undefined {
  const entries = new Set(
    dictionariesOf(dictionaries, entry).flatMap(({ items }) => {
      const item = items[slot];
      return (item?.kind === 'passes' ? item.items : [item]).map((each) =>
        each?.kind === 'instance'
          ? instanceEntry(dictionaries, each.instance)
          : unreachable('A slot of instances.'),
      );
    }),
  );
  const [only] = entries;
  return entries.size === 1 ? only : undefined;
}

const byEntry = new WeakMap<readonly Dictionary[], ReadonlyMap<FunctionId, Dictionary[]>>();

/** The dictionaries of `entry`'s instances. */
function dictionariesOf(
  dictionaries: readonly Dictionary[],
  entry: FunctionId,
): readonly Dictionary[] {
  const grouped = memo(byEntry, dictionaries, () =>
    Map.groupBy(dictionaries, (each) => each.function),
  );
  return grouped.get(entry) ?? [];
}
