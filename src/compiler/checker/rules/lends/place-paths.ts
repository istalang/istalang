/**
 * A flow place as overlap reads it (surface/flow/place-overlap.ts; proposal 25B, rule 7).
 *
 * - **Named steps:** a field, a tuple element, a variant's field, a field a trait requires, a key of
 *   one name. Each names its storage alike wherever the place is written.
 * - **Elements:** an element of an `Array` or a `Map`, an item, a key that may name several fields.
 *   Their keys are known only when running, so they may be any.
 * - **The value behind a handle** is a `behind` step. A place starts at the last handle it reads
 *   through (rules/flow/build/places.ts), so its only `behind` step is its first, and the handle
 *   is its root's value.
 * - **No step:** a union's member, an optional's value, a downcast, what a future gives. Each is
 *   the same storage seen otherwise.
 */

import type { FlowFunction, Part, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import type { OverlapPath, OverlapStep } from '../../surface/flow/place-overlap.ts';
import type { PartStep } from '../../surface/patterns/checked-steps.ts';

/** `place` as overlap reads it (the banner). */
export function placePathOf(flow: FlowFunction, place: Place): OverlapPath<ValueId> {
  return { root: place.root, steps: place.path.flatMap(({ part }) => stepsOf(flow, part)) };
}

/** Whether `place` reaches through an element or a handle: a slot something else may move. */
export function isLent(place: Place): boolean {
  return place.path.some(({ part }) => part.kind === 'element' || part.kind === 'behind');
}

const element: OverlapStep = { kind: 'element' };

function stepsOf(flow: FlowFunction, part: Part): readonly OverlapStep[] {
  switch (part.kind) {
    case 'behind':
      return [{ kind: 'behind' }];
    case 'element':
    case 'item':
      return [element];
    case 'keyed': {
      const key = flow.values[part.key]?.type;
      return key?.kind === 'literal' && typeof key.value === 'string'
        ? [{ kind: 'named', name: key.value }]
        : [element];
    }
    case 'required':
      return [{ kind: 'named', name: part.required.getter.name }];
    case 'step':
      return partStepsOf(part.step);
    case 'inside':
    case 'given':
      return [];
    default: {
      const unhandled: never = part;
      return unhandled;
    }
  }
}

function partStepsOf(step: PartStep): readonly OverlapStep[] {
  if (typeof step === 'number') {
    return [{ kind: 'named', name: String(step) }];
  }
  switch (step.kind) {
    case 'field':
    case 'variantField':
      return [{ kind: 'named', name: step.name }];
    case 'item':
    case 'rest':
    case 'length':
    case 'fieldRest':
      return [element];
    case 'member':
    case 'downcast':
      return [];
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}
