/**
 * The disposers letting go of a function value may run (./calls.ts): its captures', found by their
 * runtime type, which nothing static names where the value goes.
 *
 * - **Where:** a start's code holding a value that may carry a function reaching a disposable
 *   (`reachesDisposable`) in a field, a variant, a shared value or a type argument, at any depth
 *   (`holdsErasedDisposers`). A type carries one when a type its parts reach (tables/type-facts.ts
 *   `partsOfEntry`, `heldIn`) has one as a part of its own: reachability over the graph of type
 *   parts, each answer final, never one guessed while a cycle is followed.
 * - **What:** every type a closure is made capturing (`capturedTypesIn`), read where each closure
 *   is made, since a shared entry's registers hold one member's types (lowering/tables/folding/);
 *   a closure a shared entry makes captures what its frame or its dictionaries name.
 * - **Rejected:** rooting those, or every type's `dispose`, in every start: the prelude's waits
 *   dispose by calling what waits, so every start would call every value. An `any` value needs
 *   none: its type names every variant; nor does a constant's closure, never let go.
 */

import { nodesReachedFrom } from '../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { Definition } from '../../tables/index.ts';
import {
  type FunctionTypeReference,
  type HeldParts,
  heldIn,
  partsOfEntry,
} from '../../tables/type-facts.ts';
import { type TypeReference, typeReference } from '../../tables/types.ts';
import {
  entryAt,
  type Node,
  nodesOf,
  operandsIn,
  partsOf,
  referencesOf,
  schemas,
} from './nodes.ts';

/** Whether `node`'s code holds a value letting go of which may run a disposer no static reference names. */
export function holdsErasedDisposers(definition: Definition, node: Node): boolean {
  const [table, index] = partsOf(node);
  const entry = table === 'functions' ? entryAt(definition, table, index) : undefined;
  return (
    entry?.kind === 'code' &&
    entry.registers.some(({ type }) => mayCarryDisposingFunction(definition, type))
  );
}

const capturedCaches = new WeakMap<Definition, readonly Node[]>();

/** Every type a closure is made capturing a value of, whose disposer letting it go runs. */
export function capturedTypesIn(definition: Definition): readonly Node[] {
  return memo(capturedCaches, definition, () => {
    const shared = new Set(definition.dictionaries.map((each) => each.function));
    return definition.functions.flatMap((entry, index) => {
      if (entry.kind !== 'code') {
        return [];
      }
      const captures = operandsIn(entry)
        .filter(({ named }) => named.length > 0)
        .flatMap(({ moved }) => moved);
      if (captures.length === 0) {
        return [];
      }
      const framed = captures.flatMap((register) =>
        nodesOf(referencesOf(typeReference, entry.registers[register]?.type, ['type'])),
      );
      const ofDictionaries = shared.has(index)
        ? definition.dictionaries.flatMap((each) =>
            each.function === index
              ? nodesOf(referencesOf(schemas.dictionaries, each, ['type']))
              : [],
          )
        : [];
      return [...framed, ...ofDictionaries];
    });
  });
}

/** Whether a value of `type` may carry a function value reaching a disposable, at any depth. */
function mayCarryDisposingFunction(definition: Definition, type: TypeReference): boolean {
  const { functions, types } = heldIn(type);
  return disposing(functions) || types.some((id) => typeCarries(definition, id));
}

const carryingCaches = new WeakMap<Definition, Map<number, boolean>>();

/** Whether the type entry `id`'s values may carry such a function: some type its parts reach has one. */
function typeCarries(definition: Definition, id: number): boolean {
  const cache = memo(carryingCaches, definition, () => new Map<number, boolean>());
  return memo(cache, id, () =>
    [...nodesReachedFrom([id], (each) => entryHeld(definition, each).types)].some((each) =>
      disposing(entryHeld(definition, each).functions),
    ),
  );
}

const heldCaches = new WeakMap<Definition, Map<number, HeldParts>>();

/** What the type entry `id`'s values hold, its parts' merged, read once. */
function entryHeld(definition: Definition, id: number): HeldParts {
  const cache = memo(heldCaches, definition, () => new Map<number, HeldParts>());
  return memo(cache, id, () => {
    const parts = partsOfEntry(entryAt(definition, 'types', id)).map(heldIn);
    return {
      functions: parts.flatMap(({ functions }) => functions),
      types: parts.flatMap(({ types }) => types),
    };
  });
}

function disposing(functions: readonly FunctionTypeReference[]): boolean {
  return functions.some(({ reachesDisposable }) => reachesDisposable);
}
