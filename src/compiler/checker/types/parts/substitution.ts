/**
 * Substitution (§8.1): type parameters replaced by the types given for them, through every type
 * they appear in. A type parameter is keyed by its declaration, and a trait's `Self` by the trait's
 * (type/index.ts), so instantiating a generic declaration and applying a constraint are one
 * operation. An `any` type binds its traits' `Self`, so a substitution from outside never reaches
 * it; a constraint it takes is met by a type with that type for `Self`, and maps back the same way,
 * which is how lowering names the one trait a use of an `any` value goes through. A type written
 * through an alias stays written through it, its arguments substituted alike (type/index.ts). One
 * written as an associated type is that associated type of its owner substituted, built by the
 * rules as every one is (§5.2), never its body substituted apart: expanding one that reaches itself
 * then stops alike however it is reached. The types substitution builds are built by the program's
 * rules (type/type-rules.ts), so a union reached through it is normalized as one written with its
 * arguments in place: `T | any(Stringable)` with `T = String` is `any(Stringable)`. A recursive
 * type's graph closes again from its parts substituted (algebra/recursion/closing.ts).
 */

import type { Invalid } from '../../../syntax/tree/node.ts';
import { anyOf } from '../algebra/index.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { aliasedAs, mappedAsWritten } from '../type/alias-uses.ts';
import type { ComputedType, MappedParts, RecursiveType } from '../type/computed-types.ts';
import type {
  AnyType,
  DifferenceType,
  MeetType,
  OpenKey,
  ParameterKey,
  TraitBound,
  Type,
  TypeParameterType,
  UnionType,
} from '../type/index.ts';
import { anyOfTrait, parameterType } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { mapChildren, mapParts } from './type-parts.ts';

/** Type parameters, and variables of open systems, mapped to the types that replace them. */
export type Substitution = ReadonlyMap<OpenKey, Type>;

/** The substitution replacing nothing. */
export const noSubstitution: Substitution = new Map();

/**
 * The substitution giving a declaration's type `parameters` its `typeArguments`, in order; a
 * parameter left without one stands for the error type.
 */
export function substitutionFor(
  parameters: readonly (ParameterKey | Invalid)[],
  typeArguments: readonly Type[],
): Substitution {
  const keys = parameters.filter((each): each is ParameterKey => each.kind !== 'Invalid');
  return new Map(keys.map((key, index) => [key, typeArguments[index] ?? errorType] as const));
}

/** `type` with every type parameter in `substitution` replaced, built by the program's `rules`. */
export function substitute(type: Type, substitution: Substitution, rules: TypeRules): Type {
  if (substitution.size === 0) {
    return type;
  }
  if (type.alias?.kind === 'associated') {
    const of = substitute(type.alias.of, substitution, rules);
    return rules.associatedType(of, type.alias.name) ?? errorType;
  }
  if (type.kind === 'parameter' || type.kind === 'variable') {
    const replaced = substitution.get(type.kind === 'parameter' ? type.declaration : type.variable);
    if (replaced !== undefined) {
      return asWritten(type, replaced, substitution, rules);
    }
  }
  if (type.kind === 'any') {
    return substituteAny(type, substitution, rules);
  }
  if (type.kind === 'mapped') {
    return asWritten(type, substituteMapped(type, substitution, rules), substitution, rules);
  }
  return mapChildren(
    type,
    (child) => substitute(child, substitution, rules),
    rules,
    (part) => substituteSpelling(part, substitution, rules),
  );
}

/**
 * A mapped struct type with `substitution` applied, never to the parameter it binds (§5.2): its
 * keys and named fields first, then its value together with each key, once its keys are known
 * (type/type-rules.ts `mappedType`).
 */
function substituteMapped(type: MappedParts, substitution: Substitution, rules: TypeRules): Type {
  const outer = new Map(substitution);
  outer.delete(type.parameter);
  const map = (child: Type) => substitute(child, outer, rules);
  return rules.mappedType(
    {
      ...type,
      named: type.named.map((field) => ({ ...field, type: map(field.type) })),
      keys: map(type.keys),
    },
    outer,
  );
}

/** An `any` type with `substitution` applied, but never to the `Self` it binds. */
export function substituteAny(
  type: AnyType,
  substitution: Substitution,
  rules: TypeRules,
): AnyType {
  const outer = new Map(substitution);
  for (const { trait } of type.constraints) {
    outer.delete(trait);
  }
  const mapped = mapParts(type, (child) => substitute(child, outer, rules));
  // Built again by its constructor, which drops a constraint the others now imply (§8.3).
  return asWritten(
    type,
    mapped === type ? type : anyOf(mapped.constraints, rules),
    substitution,
    rules,
  );
}

/**
 * A type no rule of the program builds (no type parameter, union, meet, difference, recursive or
 * computed type) with `substitution` applied, still of its kind.
 */
export function substituteKept<
  Kept extends Exclude<
    Type,
    TypeParameterType | UnionType | MeetType | DifferenceType | RecursiveType | ComputedType
  >,
>(type: Kept, substitution: Substitution, rules: TypeRules): Kept {
  return asWritten(
    type,
    mapParts(type, (child) => substitute(child, substitution, rules)),
    substitution,
    rules,
  );
}

/**
 * `substituted`, written through the alias `type` was written through, if any, substituted; `type`
 * itself when substituting changed neither (parts/type-parts.ts keeps a type alike).
 */
function asWritten<Substituted extends Type>(
  type: Type,
  substituted: Substituted,
  substitution: Substitution,
  rules: TypeRules,
): Substituted {
  return mappedAsWritten(type, substituted, (part) =>
    substituteSpelling(part, substitution, rules),
  );
}

/** A member operand still names its instantiated bound after inference replaces it with a literal. */
function substituteSpelling(part: Type, substitution: Substitution, rules: TypeRules): Type {
  const actual = substitute(part, substitution, rules);
  const bound = part.alias === undefined ? unionStoodFor(part, rules) : undefined;
  if (bound === undefined) {
    return actual;
  }
  const range = substitute(bound, substitution, rules);
  return actual === part && range === bound
    ? actual
    : aliasedAs(actual, {
        kind: 'operator',
        operator: 'in',
        operands: [range],
      });
}

/** `constraint` with `substitution` applied to its trait's arguments. */
export function substituteConstraint(
  constraint: TraitBound,
  substitution: Substitution,
  rules: TypeRules,
): TraitBound {
  return {
    trait: constraint.trait,
    arguments: constraint.arguments.map((argument) => substitute(argument, substitution, rules)),
  };
}

/** `constraint` of an `any` type as met by `type`: its trait's own `Self` replaced by `type`. */
export function constraintOn(constraint: TraitBound, type: Type, rules: TypeRules): TraitBound {
  return substituteConstraint(constraint, new Map([[constraint.trait, type]]), rules);
}

/**
 * `constraint`, met by `on`, as `any` takes it (§8.3), the way back from `constraintOn`: an
 * argument that is `on` itself is the trait's own `Self`, so each type `on` may become reads it
 * alike.
 */
export function traitAsAny(constraint: TraitBound, on: Type): AnyType {
  const self = parameterType(constraint.trait);
  const typeArguments = constraint.arguments.map((each) =>
    sameNormalForm(each, on) ? self : each,
  );
  return anyOfTrait({ trait: constraint.trait, arguments: typeArguments });
}
