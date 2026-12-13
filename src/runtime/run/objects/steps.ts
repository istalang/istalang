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
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { checkedEntry, checkedIndex } from '../../natives/indexing.ts';
import type { Step } from './reference.ts';

/** The part of `node` that `step` reaches; a missing element panics. */
export function partAt(node: Value, step: Step, values: RuntimeValues): Value {
  const composite = node as CompositeValue;
  switch (step.kind) {
    case 'tuple':
      return partsOf(composite)[step.index] ?? null;
    case 'field':
      return partsOf(composite)[step.index] ?? null;
    case 'element':
      return composite.kind === 'map'
        ? (composite.entries[checkedEntry(values, composite, step.key)]?.[1] ?? null)
        : (partsOf(composite)[positionIn(composite, step.key)] ?? null);
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/** Puts `value` in place of the part of `node`, which its writer owns, that `step` reaches: the part replaced. */
export function replacedAt(node: Value, step: Step, value: Value, values: RuntimeValues): Value {
  const composite = node as CompositeValue;
  switch (step.kind) {
    case 'tuple':
    case 'field':
      return swapped(partsOf(composite), step.index, value);
    case 'element': {
      if (composite.kind !== 'map') {
        return swapped(partsOf(composite), positionIn(composite, step.key), value);
      }
      const entries = composite.entries as (readonly [Value, Value])[];
      const at = checkedEntry(values, composite, step.key);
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

/** The parts of a composite a tuple, field or array step reaches: its elements, or its fields. */
function partsOf(composite: CompositeValue): Value[] {
  switch (composite.kind) {
    case 'tuple':
    case 'array':
      return composite.elements;
    case 'struct':
    case 'variant':
      return composite.fields;
    default:
      return unreachable(`A place steps into a ${composite.kind}, which has no such parts.`);
  }
}

/** Puts `value` at `at` of `parts`: what stood there. */
function swapped(parts: Value[], at: number, value: Value): Value {
  const replaced = parts[at] ?? null;
  parts[at] = value;
  return replaced;
}

/** The position of an array's element that `key` names, from the end when negative. */
function positionIn(array: CompositeValue, key: Value): number {
  return checkedIndex(key as bigint, partsOf(array).length, 'an array');
}
