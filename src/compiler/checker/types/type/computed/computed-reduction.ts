/**
 * Reducing a type computed from others (§8.1, §4.6) one level: the one place each computed kind is
 * handed to the program's rule building it, from its parts as the caller gives them. Rebuilding a
 * type (../../parts/type-parts.ts) and closing a recursive type's graph
 * (algebra/recursion/closing.ts) both reduce through it, so a computed type reduces alike wherever
 * its parts became known.
 */

import type { Type } from '../index.ts';
import { errorType, isPrimitive, neverType } from '../primitives.ts';
import type { TypeRules } from '../type-rules.ts';
import {
  type ComputedType,
  keySourcesOf,
  type MappedConstruction,
  type MappedParts,
} from './computed-types.ts';

/**
 * What `rules` build `type` to from its parts as `map` gives them, reduced as far as they allow.
 */
export function reducedComputed(
  type: ComputedType,
  map: (child: Type) => Type,
  rules: TypeRules,
): Type {
  switch (type.kind) {
    // An associated type, a field or keys none has is reported where written; it stands for none.
    case 'associated':
      return rules.associatedType(map(type.of), type.name) ?? errorType;
    case 'field': {
      const of = map(type.of);
      // No value reaches a field of `Never`, which an instantiation may reduce a narrowed struct
      // type to (`(T - None)["id"]` at `T = None`): it is of no value either.
      return isPrimitive(of, 'Never')
        ? neverType
        : (rules.fieldType(of, map(type.key)) ?? errorType);
    }
    case 'keys':
      return rules.keysOf(map(type.of), type.without) ?? errorType;
    case 'mapped':
      return rules.mappedType(mappedParts(type, map));
    case 'match':
      // A type `match` use is reduced again, which finds it recursive or not.
      return rules.matchType(type.declaration, type.arguments.map(map));
    default: {
      const unhandled: never = type;
      return unhandled;
    }
  }
}

/** A mapped struct type's parts, each type it is built from replaced by what `map` gives. */
function mappedParts(type: MappedParts, map: (child: Type) => Type): MappedConstruction {
  return {
    origin: type.origin,
    named: type.named.map((field) => ({ ...field, type: map(field.type) })),
    parameter: type.parameter,
    keys: map(type.keys),
    value: map(type.value),
    keySources: keySourcesOf(type.keys).map(map),
  };
}
