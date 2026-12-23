/**
 * A type's own key, and its canonical key where it holds recursion (./index.ts).
 *
 * - A type holding a recursive type (§4.6) is the canonical spelling of its minimized term graph
 *   (../recursive-terms.ts), its nodes numbered from it with `~` and their structure spelled as
 *   here: equal unfoldings are one key, so a recursive type, what it unfolds to, and the same
 *   structure written out or through another alias are one type; a recursive type `match` use
 *   closes into such a graph too. A key holding `~` is no other type's.
 * - A canonical key is kept by the type's pre-key: its structure, keyed as here, down to each
 *   recursive type it reaches, spelled by that type's graph and node. A graph is immutable and
 *   minimized, so one pre-key always unfolds alike and has one key; substitution and union
 *   construction build many objects of one structure, and only the first builds a term graph. A
 *   key is kept with the first graph its pre-key reaches and goes with it, as a later revision's
 *   graphs replace an earlier one's; an identity's number is never reused, so a pre-key naming a
 *   graph gone finds nothing.
 * - A type's own key is memoized per type object, which is immutable. Comparing generic signatures
 *   up to the names of their type parameters (constructs/declarations/functions/clashes/index.ts)
 *   keys each of those parameters by its position, which is the same as substituting canonical
 *   parameters, without building them; such keys are computed afresh.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { MappedParts } from '../../type/computed/computed-types.ts';
import type { ParameterKey, Type } from '../../type/index.ts';
import type { RecursiveGraph } from '../../type/recursive-types.ts';
import { holdsRecursion } from '../../type/type-children.ts';
import { canonicalKey } from '../recursive-terms.ts';
import {
  type IdentitySpelling,
  identityOf,
  parameterKeyOf,
  structureKeyOf,
  useKeyOf,
} from './structure.ts';

/** Each type's own key, with no parameter keyed by position. */
const ownKeys = new WeakMap<Type, string>();

/** Canonical keys by pre-key, kept with the first graph each pre-key reaches (the banner). */
const canonicalKeys = new WeakMap<RecursiveGraph, Map<string, string>>();

export function typeKey(type: Type, positions?: ReadonlyMap<ParameterKey, number>): string {
  return positions === undefined || positions.size === 0
    ? memo(ownKeys, type, () => keyAt(type, undefined))
    : keyAt(type, positions);
}

/** `type`'s own key, with no parameter keyed by position: a part's key, never given a position. */
export function ownKeyOf(type: Type): string {
  return typeKey(type);
}

/** `type`'s key, `positions` keying type parameters: canonical where it holds recursion. */
function keyAt(type: Type, positions: ReadonlyMap<ParameterKey, number> | undefined): string {
  if (positions === undefined) {
    return holdsRecursion(type)
      ? keptCanonicalKey(type)
      : keyWith(type, numberedIdentities, ownKeyOf);
  }
  return keyWith(type, numberedAt(positions), (each) => typeKey(each, positions));
}

/** `TypeKeys.keyWith`: a type holding recursion from its term graph built afresh. */
export function keyWith(
  type: Type,
  spelling: IdentitySpelling,
  partKey: (part: Type) => string,
): string {
  const spell = (each: Type, eachPart: (part: Type) => string) =>
    structureKeyOf(each, spelling, eachPart);
  return holdsRecursion(type) ? canonicalKey(type, partKey, spell) : spell(type, partKey);
}

/** The canonical key of `type`, holding recursion, built once per pre-key (the banner). */
function keptCanonicalKey(type: Type): string {
  const { preKey, graph } = preKeyOf(type);
  if (graph === undefined) {
    // Only a mapped struct type's parts were reached, which it keys whole: nothing to keep it by.
    return keyWith(type, numberedIdentities, ownKeyOf);
  }
  const kept = memo(canonicalKeys, graph, () => new Map<string, string>());
  return memo(kept, preKey, () => keyWith(type, numberedIdentities, ownKeyOf));
}

/**
 * `type`'s pre-key (the banner): its structure, down to each recursive type it holds, spelled as
 * that type's graph and node; and the first graph it reaches.
 */
function preKeyOf(type: Type): { readonly preKey: string; readonly graph?: RecursiveGraph } {
  let graph: RecursiveGraph | undefined;
  const spell = (part: Type): string => {
    if (part.kind === 'recursive') {
      graph ??= part.graph;
      return `@${identityOf(part.graph)}#${part.node}`;
    }
    return holdsRecursion(part) ? structureKeyOf(part, numberedIdentities, spell) : typeKey(part);
  };
  const preKey = spell(type);
  return graph === undefined ? { preKey } : { preKey, graph };
}

/** Identities by the module's numbers, type parameters in `positions` by their position there. */
function numberedAt(positions: ReadonlyMap<ParameterKey, number> | undefined): IdentitySpelling {
  return {
    entity: (entity) => String(identityOf(entity)),
    trait: (trait) => String(identityOf(trait)),
    parameter: (type, key) => parameterKeyOf(type, positions, key),
    variable: (type, key) =>
      `'${identityOf(type.variable)}${type.memberOf === undefined ? '' : `in ${key(type.memberOf)}`}`,
    unreduced: (type, key) =>
      type.kind === 'mapped' ? mappedKeyOf(type, positions) : useKeyOf(type, key),
  };
}

/** Identities by the module's numbers: a type's own key's. */
export const numberedIdentities = numberedAt(undefined);

/**
 * A mapped struct type's key: its named fields' in name order, its keys' and its value's, its own
 * parameter keyed by how many mapped types bind one around it, so two alike up to that name are one
 * type.
 */
function mappedKeyOf(
  type: MappedParts,
  positions: ReadonlyMap<ParameterKey, number> | undefined,
): string {
  const outer = positions ?? new Map<ParameterKey, number>();
  const bound = -1 - [...outer.values()].filter((position) => position < 0).length;
  const inner = new Map([...outer, [type.parameter, bound]]);
  // Its named fields are a set, as an anonymous struct's are: keyed in name order (B127).
  const named = [...type.named]
    .sort((one, other) => (one.name < other.name ? -1 : Number(one.name > other.name)))
    .map((field) => `${field.name}:${typeKey(field.type, positions)}`);
  const mapped = `[${typeKey(type.keys, positions)}]:${typeKey(type.value, inner)}`;
  return `*{${[...named, mapped].join(',')}}`;
}
