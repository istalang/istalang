/**
 * Following one step of a place's path (reference.ts `Step`): reading the part it reaches, and
 * replacing it in a node its writer owns.
 *
 * - **An element step** is an `Array`'s or a `Map`'s, as the node tells: an array's key a position,
 *   from the end when negative, a map's a key it holds; either panics where no element stands, as
 *   indexing does (../../natives/indexing.ts). The kind is never stored in the step, so the
 *   Definition says only what a place means (docs/arch/definition.md, "Places").
 * - **A map's entries are replaced, never changed** (foundation/language/values `copiedMap`): a copy
 *   shares them, so replacing an element's value puts a new entry where the old one stood.
 */

import type { RuntimeValues } from '../../../definition/values/equality.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { checkedEntry, checkedIndex } from '../../natives/indexing.ts';
import type { Step } from './reference.ts';

/** What a step may stand on: a composite's parts, by kind. */
interface Steppable {
  readonly kind: string;
  readonly elements?: Value[];
  readonly fields?: Value[];
  readonly entries?: (readonly [Value, Value])[];
}

/** The part of `node` that `step` reaches; a missing element panics. */
export function partAt(node: Value, step: Step, values: RuntimeValues): Value {
  const steppable = node as unknown as Steppable;
  switch (step.kind) {
    case 'tuple':
      return steppable.elements?.[step.index] ?? null;
    case 'field':
      return steppable.fields?.[step.index] ?? null;
    case 'element':
      return steppable.entries === undefined
        ? (steppable.elements?.[positionIn(steppable, step.key)] ?? null)
        : (steppable.entries[entryIn(steppable, step.key, values)]?.[1] ?? null);
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/** Puts `value` in place of the part of `node`, which its writer owns, that `step` reaches: the part replaced. */
export function replacedAt(node: Value, step: Step, value: Value, values: RuntimeValues): Value {
  const steppable = node as unknown as Steppable;
  switch (step.kind) {
    case 'tuple':
      return swapped(steppable.elements ?? [], step.index, value);
    case 'field':
      return swapped(steppable.fields ?? [], step.index, value);
    case 'element': {
      const { entries } = steppable;
      if (entries === undefined) {
        return swapped(steppable.elements ?? [], positionIn(steppable, step.key), value);
      }
      const at = entryIn(steppable, step.key, values);
      const [key, replaced] = entries[at] ?? unreachable('A found entry is gone.');
      entries[at] = [key, value];
      return replaced;
    }
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/** Puts `value` at `at` of `parts`: what stood there. */
function swapped(parts: Value[], at: number, value: Value): Value {
  const replaced = parts[at] ?? null;
  parts[at] = value;
  return replaced;
}

/** The position of an array's element that `key` names, from the end when negative. */
function positionIn(node: Steppable, key: Value): number {
  return checkedIndex(key as bigint, node.elements?.length ?? 0, 'an array');
}

/** The position of a map's entry of `key`. */
function entryIn(node: Steppable, key: Value, values: RuntimeValues): number {
  return checkedEntry(values.entryPosition(node as never, key));
}
