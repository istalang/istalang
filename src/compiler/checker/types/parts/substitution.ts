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
import {
  type ComputedType,
  keySourcesOf,
  type MappedParts,
} from '../type/computed/computed-types.ts';
import { functionType } from '../type/functions/function-types.ts';
import type {
  AnyType,
  DifferenceType,
  FunctionType,
  MeetType,
  OpenKey,
  ParameterKey,
  TraitBound,
  TraitBoundOf,
  Type,
  TypeParameterType,
  UnionType,
  VariableType,
} from '../type/index.ts';
import { anyOfTrait, isBareOpen, parameterType } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import type { RecursiveType } from '../type/recursive-types.ts';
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

/**
 * `outer` and `own` as one substitution, `own` deciding a key both hold: a requirement's trait
 * mapping (`Self`, the trait's parameters) with what its function's own type parameters are.
 */
export function mappedWith(outer: Substitution, own: Substitution): Substitution {
  return outer.size === 0 ? own : new Map([...outer, ...own]);
}

/** `type` with every type parameter in `substitution` replaced, built by the program's `rules`. */
export function substitute(type: Type, substitution: Substitution, rules: TypeRules): Type {
  return substitutedIn(substituting(substitution, rules), type);
}

/**
 * One substitution being applied: what it replaces, the rules building what it gives, and each type
 * it has substituted so far. A type written through an alias is substituted both as it expands and
 * as it is written, each of its arguments reached twice, so through nested aliases a type shared by
 * both is reached once per path, twice as many at every alias (`N4<N4<…>>`), unless each is
 * substituted once. What it substituted is kept for the one application only, never longer: the
 * rules may answer a type differently later, while the checker is still working out what it reaches.
 */
interface Substituting {
  readonly substitution: Substitution;
  readonly rules: TypeRules;
  readonly done: Map<Type, Type>;
}

/** An application of `substitution`, built by `rules`, that has substituted nothing yet. */
function substituting(substitution: Substitution, rules: TypeRules): Substituting {
  return { substitution, rules, done: new Map() };
}

/** `type` with `applying`'s substitution applied, each type once. */
function substitutedIn(applying: Substituting, type: Type): Type {
  if (applying.substitution.size === 0) {
    return type;
  }
  return memo(applying.done, type, () => substitutedOnce(applying, type));
}

/** `type` with `applying`'s substitution applied, its parts through `substitutedIn`. */
function substitutedOnce(applying: Substituting, type: Type): Type {
  const { substitution, rules } = applying;
  if (type.alias?.kind === 'associated') {
    const of = substitutedIn(applying, type.alias.of);
    return rules.associatedType(of, type.alias.name) ?? errorType;
  }
  if (type.kind === 'function') {
    const packed = substitutedPack(applying, type);
    if (packed !== undefined) {
      return asWritten(applying, type, packed);
    }
  }
  if (isBareOpen(type)) {
    const replaced = substitution.get(keyOf(type));
    if (replaced !== undefined) {
      return asWritten(applying, type, valuesTuple(replaced));
    }
  }
  if (type.kind === 'any') {
    return anyIn(applying, type);
  }
  if (type.kind === 'mapped') {
    return asWritten(applying, type, mappedIn(applying, type));
  }
  return mapChildren(
    type,
    (child) => substitutedIn(applying, child),
    rules,
    (part) => spellingIn(applying, part),
  );
}

/**
 * The function type `type` with `applying`'s substitution applied, where it replaces its pack: the
 * pack's tuple flattens into parameters passed as its items are (§8.1), so a pack forwards its
 * items' words, which the tuple standing for the same pack as a value drops (`valuesTuple`);
 * undefined where the substitution leaves its pack.
 */
function substitutedPack(applying: Substituting, type: FunctionType): FunctionType | undefined {
  const { pack } = type;
  const bound =
    pack?.kind === 'parameter' || pack?.kind === 'variable'
      ? applying.substitution.get(keyOf(pack))
      : undefined;
  if (bound === undefined) {
    return undefined;
  }
  const fixed = substitutedIn(
    applying,
    functionType({ ...type, alias: undefined, pack: undefined }),
  );
  return fixed.kind === 'function' ? functionType({ ...fixed, pack: bound }) : undefined;
}

/** What a type parameter or a variable is keyed by in a substitution. */
function keyOf(type: TypeParameterType | VariableType): OpenKey {
  return type.kind === 'parameter' ? type.declaration : type.variable;
}

/** `applying`'s substitution but for what `bound` binds: an application of its own. */
function without(applying: Substituting, bound: readonly OpenKey[]): Substituting {
  const outer = new Map(applying.substitution);
  for (const key of bound) {
    outer.delete(key);
  }
  return substituting(outer, applying.rules);
}

/**
 * A mapped struct type with `applying`'s substitution applied, never to the parameter it binds
 * (§5.2): its keys and named fields first, then its value together with each key, once its keys are
 * known (type/type-rules.ts `mappedType`).
 */
function mappedIn(applying: Substituting, type: MappedParts): Type {
  const outer = without(applying, [type.parameter]);
  const map = (child: Type) => substitutedIn(outer, child);
  return applying.rules.mappedType(
    {
      ...type,
      named: type.named.map((field) => ({ ...field, type: map(field.type) })),
      keys: map(type.keys),
      keySources: keySourcesOf(type.keys).map(map),
    },
    outer.substitution,
  );
}

/** An `any` type with `substitution` applied, but never to the `Self` it binds. */
export function substituteAny(
  type: AnyType,
  substitution: Substitution,
  rules: TypeRules,
): AnyType {
  return anyIn(substituting(substitution, rules), type);
}

/** An `any` type with `applying`'s substitution applied, but never to the `Self` it binds. */
function anyIn(applying: Substituting, type: AnyType): AnyType {
  const outer = without(
    applying,
    type.traitBounds.map(({ trait }) => trait),
  );
  const mapped = mapParts(type, (child) => substitutedIn(outer, child));
  // Built again by its constructor, which drops a trait bound the others now imply (§8.3).
  return asWritten(
    applying,
    type,
    mapped === type ? type : anyOf(mapped.traitBounds, applying.rules),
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
  const applying = substituting(substitution, rules);
  return asWritten(
    applying,
    type,
    mapParts(type, (child) => substitutedIn(applying, child)),
  );
}

/**
 * `substituted`, written through the alias `type` was written through, if any, substituted; `type`
 * itself when substituting changed neither (parts/type-parts.ts keeps a type alike).
 */
function asWritten<Substituted extends Type>(
  applying: Substituting,
  type: Type,
  substituted: Substituted,
): Substituted {
  return mappedAsWritten(type, substituted, (part) => spellingIn(applying, part));
}

/** A member operand still names its instantiated bound after inference replaces it with a literal. */
function spellingIn(applying: Substituting, part: Type): Type {
  const actual = substitutedIn(applying, part);
  const bound = part.alias === undefined ? unionStoodFor(part, applying.rules) : undefined;
  if (bound === undefined) {
    return actual;
  }
  const range = substitutedIn(applying, bound);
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
  return substituteTraitBoundBy<Type, TraitBound>(
    traitBound,
    substitution,
    rules,
    (substituted, argument) => substituted(argument),
  );
}

/**
 * `traitBound` with `substitution` applied to each argument as `substituteArgument` applies it,
 * given what substitutes a type, as a bound proposed at every type keeps that argument.
 */
export function substituteTraitBoundBy<Argument, Bound extends TraitBoundOf<Argument>>(
  traitBound: Bound,
  substitution: Substitution,
  rules: TypeRules,
  substituteArgument: (substituted: (type: Type) => Type, argument: Argument) => Argument,
): Bound {
  const applying = substituting(substitution, rules);
  const substituted = (type: Type) => substitutedIn(applying, type);
  return {
    ...traitBound,
    arguments: traitBound.arguments.map((argument) => substituteArgument(substituted, argument)),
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
