/**
 * Substitution (§8.1): type parameters replaced by the types given for them, through every type
 * they appear in. A type parameter is keyed by its declaration, and a trait's `Self` by the trait's
 * (type/index.ts), so instantiating a generic declaration and applying a trait bound are one
 * operation. An `any` type binds its traits' `Self`, so a substitution from outside never reaches
 * it; a trait bound it takes is met by a type with that type for `Self`, and maps back the same
 * way, which is how lowering names the one trait a use of an `any` value goes through. A type
 * written through an alias stays written through it, its arguments substituted alike
 * (type/index.ts). One written as an associated type is that associated type of its owner
 * substituted, built by the rules as every one is (§5.2), never its body substituted apart:
 * expanding one that reaches itself then stops alike however it is reached. The types substitution
 * builds are built by the program's rules (type/type-rules.ts), so a union reached through it is
 * normalized as one written with its arguments in place: `T | any(Stringable)` with `T = String` is
 * `any(Stringable)`. A recursive type's graph closes again from its parts substituted
 * (algebra/recursion/closing.ts). A pack bound to a tuple standing for arguments keeps how each is
 * passed only where it ends a function type, its words forwarded (§8.1); anywhere else it stands
 * for the tuple of their values, which no word is part of.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import { anyOf } from '../algebra/index.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { aliasedAs, mappedAsWritten } from '../type/alias-uses.ts';
import type { ComputedType, MappedParts, RecursiveType } from '../type/computed-types.ts';
import { functionType } from '../type/functions/function-types.ts';
import type {
  AnyType,
  DifferenceType,
  FunctionType,
  MeetType,
  OpenKey,
  ParameterKey,
  TraitBound,
  Type,
  TypeParameterType,
  UnionType,
  VariableType,
} from '../type/index.ts';
import { anyOfTrait, isBareOpen, parameterType } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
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
  if (substituting !== undefined) {
    const done = memo(
      memo(substituting, rules, () => new WeakMap()),
      substitution,
      () => new Map(),
    );
    return memo(done, type, () => substitutedOnce(type, substitution, rules));
  }
  substituting = new WeakMap();
  try {
    return substitute(type, substitution, rules);
  } finally {
    substituting = undefined;
  }
}

/**
 * What the outermost `substitute` running has substituted so far, by rules and substitution: a
 * type written through an alias is substituted both as it expands and as it is written, each of
 * its arguments reached twice, so through nested aliases a type shared by both is reached once per
 * path, twice as many at every level (`N4<N4<…>>`), unless each is substituted once. Kept for one
 * outermost call only, never longer: the rules may answer a type differently later, while the
 * checker is still working out what it reaches. Threading the cache through each part's mapper
 * instead was rejected: every helper here and `mapChildren`'s callbacks would carry it.
 */
let substituting: WeakMap<TypeRules, WeakMap<Substitution, Map<Type, Type>>> | undefined;

/** `type` with `substitution` applied, its parts through `substitute`. */
function substitutedOnce(type: Type, substitution: Substitution, rules: TypeRules): Type {
  if (type.alias?.kind === 'associated') {
    const of = substitute(type.alias.of, substitution, rules);
    return rules.associatedType(of, type.alias.name) ?? errorType;
  }
  if (type.kind === 'function') {
    const packed = substitutedPack(type, substitution, rules);
    if (packed !== undefined) {
      return asWritten(type, packed, substitution, rules);
    }
  }
  if (isBareOpen(type)) {
    const replaced = substitution.get(keyOf(type));
    if (replaced !== undefined) {
      return asWritten(type, valuesTuple(replaced), substitution, rules);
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
 * The function type `type` with `substitution` applied, where it replaces its pack: the pack's
 * tuple flattens into parameters passed as its items are (§8.1), so a pack forwards its items'
 * words, which the tuple standing for the same pack as a value drops (`valuesTuple`); undefined
 * where `substitution` leaves its pack.
 */
function substitutedPack(
  type: FunctionType,
  substitution: Substitution,
  rules: TypeRules,
): FunctionType | undefined {
  const { pack } = type;
  const bound =
    pack?.kind === 'parameter' || pack?.kind === 'variable'
      ? substitution.get(keyOf(pack))
      : undefined;
  if (bound === undefined) {
    return undefined;
  }
  const fixed = substitute(
    functionType({ ...type, alias: undefined, pack: undefined }),
    substitution,
    rules,
  );
  return fixed.kind === 'function' ? functionType({ ...fixed, pack: bound }) : undefined;
}

/** What a type parameter or a variable is keyed by in a substitution. */
function keyOf(type: TypeParameterType | VariableType): OpenKey {
  return type.kind === 'parameter' ? type.declaration : type.variable;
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
  for (const { trait } of type.traitBounds) {
    outer.delete(trait);
  }
  const mapped = mapParts(type, (child) => substitute(child, outer, rules));
  // Built again by its constructor, which drops a trait bound the others now imply (§8.3).
  return asWritten(
    type,
    mapped === type ? type : anyOf(mapped.traitBounds, rules),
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

/** `traitBound` with `substitution` applied to its trait's arguments. */
export function substituteTraitBound(
  traitBound: TraitBound,
  substitution: Substitution,
  rules: TypeRules,
): TraitBound {
  return {
    ...traitBound,
    arguments: traitBound.arguments.map((argument) => substitute(argument, substitution, rules)),
  };
}

/** `traitBound` of an `any` type as met by `type`: its trait's own `Self` replaced by `type`. */
export function traitBoundOn(traitBound: TraitBound, type: Type, rules: TypeRules): TraitBound {
  return substituteTraitBound(traitBound, new Map([[traitBound.trait, type]]), rules);
}

/**
 * `traitBound`, met by `on`, as `any` takes it (§8.3), the way back from `traitBoundOn`: an
 * argument that is `on` itself is the trait's own `Self`, so each type `on` may become reads it
 * alike.
 */
export function traitAsAny(traitBound: TraitBound, on: Type): AnyType {
  const self = parameterType(traitBound.trait);
  const typeArguments = traitBound.arguments.map((each) =>
    sameNormalForm(each, on) ? self : each,
  );
  return anyOfTrait({ trait: traitBound.trait, arguments: typeArguments });
}

/**
 * `type` as a value's type: a tuple standing for arguments as the tuple of their values, since how
 * an argument is passed is no part of a value (§8.1); any other type as it is.
 */
function valuesTuple(type: Type): Type {
  return type.kind === 'tuple' && type.passings !== undefined ? tupleType(type.elements) : type;
}
