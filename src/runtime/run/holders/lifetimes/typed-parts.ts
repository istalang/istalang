/**
 * A value's parts with their types, read off the type table: what holding the parts of a value a
 * native built takes, each part kept by its own type, and what a collection's items are.
 */

import type { RunType, TypeReference } from '../../../../definition/tables/types.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
} from '../../../../definition/values/values.ts';

/** The parts of `node`, of `type`, each with its type; a closure's captures, untyped, are held as functions are. */
export function typedParts(
  types: readonly RunType[],
  node: CompositeValue,
  type: TypeReference,
): [Value, TypeReference][] {
  const function_: TypeReference = {
    kind: 'function',
    parameters: [],
    result: { kind: 'primitive', name: 'Unit' },
  };
  const of = (values: readonly Value[], typeAt: (at: number) => TypeReference | undefined) =>
    values.map((value, at): [Value, TypeReference] => [value, typeAt(at) ?? function_]);
  if (type.kind === 'tuple' && node.kind === 'tuple') {
    return of(node.elements, (at) => type.elements[at]);
  }
  const entry = type.kind === 'named' ? types[type.type] : undefined;
  switch (entry?.kind) {
    case 'alias':
      return typedParts(types, node, entry.type);
    case 'struct':
      return node.kind === 'struct' ? of(node.fields, (at) => entry.fields[at]?.type) : [];
    case 'enum':
      return node.kind === 'variant'
        ? of(node.fields, (at) => entry.variants[node.variant]?.fields[at]?.type)
        : [];
    case 'extern':
      return node.kind === 'array' || node.kind === 'map'
        ? of(childValues(node), (at) => itemTypeOf(types, type, at))
        : [];
    default:
      return of(childValues(node), () => undefined);
  }
}

/**
 * The type of item `at` of a collection of `type`, an array's or a map's, taking its items in turn:
 * an array's elements, or a map's keys and values alternately.
 */
export function itemTypeOf(
  types: readonly RunType[],
  type: TypeReference,
  at: number,
): TypeReference | undefined {
  const entry = type.kind === 'named' ? types[type.type] : undefined;
  if (entry?.kind === 'alias') {
    return itemTypeOf(types, entry.type, at);
  }
  return entry?.kind === 'extern' ? entry.arguments[at % entry.arguments.length] : undefined;
}
