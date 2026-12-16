/**
 * The disposers letting go of a function value may run (./calls.ts): its captures', found by their
 * runtime type, which nothing static names where the value goes.
 *
 * - **Where:** a start's code holding a value that may carry a function reaching a disposable
 *   (`reachesDisposable`) in a field, a variant, a shared value or a type argument, at any depth
 *   (`holdsErasedDisposers`). A type carries one when a type its parts reach has one as a part of
 *   its own: reachability over the graph of type parts, each answer final, never one guessed while
 *   a cycle is followed.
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
import { type TypeDefinition, type TypeReference, typeReference } from '../../tables/types.ts';
import { entryAt, type Node, operandsIn, partsOf, referencesOf, schemas } from './nodes.ts';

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
        typesOf(referencesOf(typeReference, entry.registers[register]?.type, ['type'])),
      );
      const ofDictionaries = shared.has(index)
        ? definition.dictionaries.flatMap((each) =>
            each.function === index
              ? typesOf(referencesOf(schemas.dictionaries, each, ['type']))
              : [],
          )
        : [];
      return [...framed, ...ofDictionaries];
    });
  });
}

function typesOf(references: ReturnType<typeof referencesOf>): readonly Node[] {
  return references.map(({ node }) => node);
}

/** Whether a value of `type` may carry a function value reaching a disposable, at any depth. */
function mayCarryDisposingFunction(definition: Definition, type: TypeReference): boolean {
  const { direct, named } = partsOfReference(type);
  return direct || named.some((id) => typeCarries(definition, id));
}

const carryingCaches = new WeakMap<Definition, Map<number, boolean>>();

/** Whether the type entry `id`'s values may carry such a function: some type its parts reach has one. */
function typeCarries(definition: Definition, id: number): boolean {
  const cache = memo(carryingCaches, definition, () => new Map<number, boolean>());
  return memo(cache, id, () =>
    [...nodesReachedFrom([id], (each) => ownParts(definition, each).named)].some(
      (each) => ownParts(definition, each).direct,
    ),
  );
}

/** What a type reference holds: a function reaching a disposable itself, and the type entries it names. */
interface ReferenceParts {
  readonly direct: boolean;
  readonly named: readonly number[];
}

/** The parts of the type entry `id`'s values, each reference's merged. */
function ownParts(definition: Definition, id: number): ReferenceParts {
  const parts = partsOfType(entryAt(definition, 'types', id)).map(partsOfReference);
  return {
    direct: parts.some(({ direct }) => direct),
    named: parts.flatMap(({ named }) => named),
  };
}

/** What `type` holds, structurally: a function's own reach, a tuple's elements', a named entry. */
function partsOfReference(type: TypeReference): ReferenceParts {
  switch (type.kind) {
    case 'function':
      return { direct: type.reachesDisposable, named: [] };
    case 'tuple': {
      const elements = type.elements.map(partsOfReference);
      return {
        direct: elements.some(({ direct }) => direct),
        named: elements.flatMap(({ named }) => named),
      };
    }
    case 'named':
      return { direct: false, named: [type.type] };
    case 'primitive':
    case 'reference':
      return { direct: false, named: [] };
    default: {
      const unhandled: never = type;
      return unhandled;
    }
  }
}

/** What a value of `entry`'s type holds: its arguments, and its fields, variants' or shared value. */
function partsOfType(entry: TypeDefinition): readonly TypeReference[] {
  const own = ((): readonly TypeReference[] => {
    switch (entry.kind) {
      case 'struct':
        return entry.fields.map(({ type }) => type);
      case 'enum':
        return entry.variants.flatMap(({ fields }) => fields.map(({ type }) => type));
      case 'shared':
        return [{ kind: 'named', type: entry.value }];
      case 'alias':
        return [entry.type];
      case 'extern':
        return [];
      default: {
        const unhandled: never = entry;
        return unhandled;
      }
    }
  })();
  return [...entry.arguments, ...own];
}
