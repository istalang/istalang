/**
 * What a type entry tells lowering, codegen and the runtime, derived from the table alone: how a
 * value of it lives and is disposed, its representation, its roles, and how an outcome of it is
 * encoded. The persisted shapes stay in types.ts, which changes only with the format version.
 */

import type { PrimitiveName } from '../../foundation/language/primitives.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { InstanceReference } from './instance-reference.ts';
import type { EnumRole, ExternRole, RunType, TypeReference } from './types.ts';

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

/** A function type, as a reference names one. */
export type FunctionTypeReference = Extract<TypeReference, { readonly kind: 'function' }>;

/** What a value of a type holds as it is: the function values it is, and the entries its values are. */
export interface HeldParts {
  readonly functions: readonly FunctionTypeReference[];
  readonly types: readonly number[];
}

/**
 * What a value of `reference` holds as it is, a tuple's elements' included: never what a function
 * takes or gives, nor what a `&` reference's place holds, which the reference doesn't hold.
 */
export function heldIn(reference: TypeReference): HeldParts {
  switch (reference.kind) {
    case 'function':
      return { functions: [reference], types: [] };
    case 'tuple': {
      const elements = reference.elements.map(heldIn);
      return {
        functions: elements.flatMap(({ functions }) => functions),
        types: elements.flatMap(({ types }) => types),
      };
    }
    case 'named':
      return { functions: [], types: [reference.type] };
    case 'primitive':
    case 'reference':
      return { functions: [], types: [] };
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/**
 * What a value of the type entry `entry` holds: its type arguments (an `Array`'s items), and its
 * fields, its variants' fields or its shared value; an extern type holds only its arguments.
 */
export function partsOfEntry(entry: RunType): readonly TypeReference[] {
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

/**
 * Whether a value of `reference` may reach a disposable: a function value as its type's `Send`
 * says (§7.4), and a reference what its place holds.
 */
export function reachesDisposable(types: readonly RunType[], reference: TypeReference): boolean {
  switch (reference.kind) {
    case 'primitive':
      return false;
    case 'named':
      return types[reference.type]?.disposable === true;
    case 'tuple':
      return reference.elements.some((element) => reachesDisposable(types, element));
    case 'function':
      return reference.reachesDisposable;
    case 'reference':
      return reachesDisposable(types, reference.to);
    default: {
      const unhandled: never = reference;
      return unhandled;
    }
  }
}

/** How a backend keeps holders of a type's values (`lifetimeOf`). */
export type Lifetime = 'counted' | 'plain';

/**
 * How a backend keeps holders of values of `reference` (ir-first design, decision 5; proposal 25B,
 * rule 3): `counted`, each holder counted, as every heap value is, so what loses its last holder is
 * let go of and a write changes in place only what has one; `plain`, a scalar or a handle reaching
 * no disposable, whose holders nothing counts. A type entry's `heap` says only that its values are
 * allocations: a host value's and a shared struct's change behind their own seams, so they are
 * `plain` unless they reach a disposable, which a counted handle's last holder disposes. A
 * variable's cell (role `cell`) is counted: lowering alone makes and holds one, in the variable's
 * register and the closures capturing it, so its last holder lets go of its value, which a write
 * through the next cell holding it then changes in place.
 */
export function lifetimeOf(types: readonly RunType[], reference: TypeReference): Lifetime {
  if (reachesDisposable(types, reference)) {
    return 'counted';
  }
  switch (reference.kind) {
    case 'primitive':
    case 'reference':
      return 'plain';
    case 'tuple':
    case 'function':
      return 'counted';
    case 'named': {
      const entry = types[reference.type];
      if (entry === undefined || !entry.heap) {
        return 'plain';
      }
      // A host value and a shared struct's handle change only behind their own seams.
      const behindSeam =
        (entry.kind === 'extern' &&
          entry.role !== 'array' &&
          entry.role !== 'map' &&
          entry.role !== 'cell') ||
        entry.kind === 'shared';
      return behindSeam ? 'plain' : 'counted';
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
 * counted value is a reference its backend counts; a plain one is a primitive, each of its
 * own width (`Int`, `Float`, …), an enum's bare tag (`tag`), or a pointer it never counts: a run
 * object's or a host value's handle, or a place (`handle`).
 */
export type Representation =
  | { readonly kind: 'primitive'; readonly name: PrimitiveName }
  | { readonly kind: 'tag' | 'handle' | 'counted' };

/** Whether values of two representations are held alike. */
export function sameRepresentation(first: Representation, second: Representation): boolean {
  return (
    first.kind === second.kind &&
    (first.kind !== 'primitive' || (second.kind === 'primitive' && first.name === second.name))
  );
}

/** The representation of values of `reference` (`Representation`). */
export function representationOf(
  types: readonly RunType[],
  reference: TypeReference,
): Representation {
  if (lifetimeOf(types, reference) === 'counted') {
    return { kind: 'counted' };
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
  types: readonly RunType[],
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
  types: readonly RunType[],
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
export function isResourceType(types: readonly RunType[], type: number): boolean {
  const entry = types[type];
  return entry?.kind === 'extern' && entry.role === undefined && entry.dispose !== undefined;
}

/** The `dispose` a value of type entry `type` of `types` runs when it loses its last holder. */
export function disposeOf(types: readonly RunType[], type: number): InstanceReference | undefined {
  const entry = types[type];
  return entry?.kind === 'shared' || entry?.kind === 'extern' ? entry.dispose : undefined;
}
