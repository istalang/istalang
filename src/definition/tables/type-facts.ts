/**
 * What a type entry tells lowering, codegen and the runtime, derived from the table alone: how a
 * value of it lives and is disposed, its representation, its roles, and how an outcome of it is
 * encoded. The persisted shapes stay in types.ts, which changes only with the format version.
 */

import type { PrimitiveName } from '../../foundation/language/primitives.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { InstanceReference } from './instance-reference.ts';
import type { EnumRole, ExternRole, TypeDefinition, TypeReference } from './types.ts';

/** The type-table entries `reference` names, at any depth. */
export function typesIn(reference: TypeReference): readonly number[] {
  switch (reference.kind) {
    case 'primitive':
      return [];
    case 'named':
      return [reference.type];
    case 'tuple':
      return reference.elements.flatMap(typesIn);
    case 'function':
      return [...reference.parameters, reference.result].flatMap(typesIn);
    case 'reference':
      return typesIn(reference.to);
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/**
 * Whether a value of `reference` may reach a disposable: a function value may, its type not saying
 * what it captured (§16), and a reference reaches what its place holds.
 */
function reachesDisposable(types: readonly TypeDefinition[], reference: TypeReference): boolean {
  switch (reference.kind) {
    case 'primitive':
      return false;
    case 'named':
      return types[reference.type]?.disposable === true;
    case 'tuple':
      return reference.elements.some((element) => reachesDisposable(types, element));
    case 'function':
      return true;
    case 'reference':
      return reachesDisposable(types, reference.to);
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/** How a backend keeps holders of a type's values (`lifetimeOf`). */
export type Lifetime = 'counted' | 'inPlace' | 'plain';

/**
 * How a backend keeps holders of values of `reference` (ir-first design, decision 5): `counted`,
 * each holder counted, as what reaches a disposable is; `inPlace`, an allocation shared between
 * holders, whose holders a backend counts to free it or to change it in place when unique; `plain`,
 * a scalar or a handle reaching no disposable, whose holders nothing counts. A type entry's `heap`
 * says only that its values are allocations: a host value's and a shared struct's change behind
 * their own seams, so they are `plain`.
 */
export function lifetimeOf(types: readonly TypeDefinition[], reference: TypeReference): Lifetime {
  if (reachesDisposable(types, reference)) {
    return 'counted';
  }
  switch (reference.kind) {
    case 'primitive':
    case 'reference':
      return 'plain';
    case 'tuple':
    case 'function':
      return 'inPlace';
    case 'named': {
      const entry = types[reference.type];
      if (entry === undefined || !entry.heap) {
        return 'plain';
      }
      // A host value and a shared struct's handle change only behind their own seams.
      const behindSeam =
        (entry.kind === 'extern' && entry.role !== 'array' && entry.role !== 'map') ||
        entry.kind === 'shared';
      return behindSeam ? 'plain' : 'inPlace';
    }
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/**
 * How every backend represents values of a type (definition.md, "Types and locations"): the class
 * whose values each backend holds, passes, stores and lets go of alike, so code typed by one type
 * of a class runs values of any other (a shared entry, lowering/tables/folding/). A
 * counted or in-place value is a reference its backend counts; a plain one is a primitive, each of its
 * own width (`Int`, `Float`, …), an enum's bare tag (`tag`), or a pointer it never counts: a run
 * object's or a host value's handle, or a place (`handle`).
 */
export type Representation =
  | { readonly kind: 'primitive'; readonly name: PrimitiveName }
  | { readonly kind: 'tag' | 'handle' | Exclude<Lifetime, 'plain'> };

/** Whether values of two representations are held alike. */
export function sameRepresentation(first: Representation, second: Representation): boolean {
  return (
    first.kind === second.kind &&
    (first.kind !== 'primitive' || (second.kind === 'primitive' && first.name === second.name))
  );
}

/** The representation of values of `reference` (`Representation`). */
export function representationOf(
  types: readonly TypeDefinition[],
  reference: TypeReference,
): Representation {
  const lifetime = lifetimeOf(types, reference);
  if (lifetime !== 'plain') {
    return { kind: lifetime };
  }
  switch (reference.kind) {
    case 'primitive':
      return { kind: 'primitive', name: reference.name };
    case 'named':
      return { kind: types[reference.type]?.kind === 'enum' ? 'tag' : 'handle' };
    case 'reference':
      return { kind: 'handle' };
    case 'tuple':
    case 'function':
      return unreachable('A tuple or a function is never plain.');
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/** Whether type entry `type` of `types` has `role`, an extern type's or an enum's. */
export function hasRole(
  types: readonly TypeDefinition[],
  type: number,
  role: ExternRole | EnumRole,
): boolean {
  const entry = types[type];
  return (entry?.kind === 'extern' || entry?.kind === 'enum') && entry.role === role;
}

/**
 * The instance encoding the outcome of an instance spawned as the `Instance<T>` type entry `type`
 * of `types` (§17.4); undefined when no codec writes `T`.
 */
export function outcomeEncoderOf(
  types: readonly TypeDefinition[],
  type: number,
): InstanceReference | undefined {
  const entry = types[type];
  return entry?.kind === 'extern' ? entry.encoder : undefined;
}

/**
 * Whether a value of the extern type entry `type` of `types` is a resource object behind a handle
 * (§16): a host's type declaring a `dispose`, so its values have an identity of their own. Any
 * other host type's values are its host's JSON, as plain as an int.
 */
export function isResourceType(types: readonly TypeDefinition[], type: number): boolean {
  const entry = types[type];
  return entry?.kind === 'extern' && entry.role === undefined && entry.dispose !== undefined;
}

/** The `dispose` a value of type entry `type` of `types` runs when it loses its last holder. */
export function disposeOf(
  types: readonly TypeDefinition[],
  type: number,
): InstanceReference | undefined {
  const entry = types[type];
  return entry?.kind === 'shared' || entry?.kind === 'extern' ? entry.dispose : undefined;
}
