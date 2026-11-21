/**
 * Proposal 21's algebra: a type is the set of its values, and every question about types is one of
 * emptiness (Rule 1, questions.ts). This is its constructors' surface, and lowering's: the normal
 * forms, its samples and the constructors exhaustiveness splits it into; a value's layout is
 * layout.ts's.
 *
 * - Each function takes the part of the seam it reads (`AlgebraRules`), never the declarations.
 *   Its answers are `Answer`s: "not yet" while a type isn't known yet or a question is past its
 *   budget, never a type standing for it (Rule 2).
 * - The constructors build the normal forms. A union merges every member below another (Rule 4),
 *   an `any` member's absorbing among them. A meet distributes over unions and reduces per
 *   component, two function types to their greatest lower bound; it stays a `meet` only where a
 *   part can't reduce, a type parameter, a variable or a computed type. A difference reduces where
 *   the rest is a normal form (`Int? - None` is `Int`), else stays one (`Int - 0`); nested ones
 *   flatten (Rule 6). One function per question, each pure: no constructor picks between a meet
 *   and a difference by a flag.
 * - The `None` helpers (`optionalOf`, `presentPart`, `mayBeNone`) are the only spellings of `None`
 *   questions, though the union, the difference and emptiness could each say them.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { folded } from '../identity/folding.ts';
import { coreUnionOf, sameConstraint, sameNormalForm, typeReading } from '../identity/identity.ts';
import { typeText } from '../text/type-text.ts';
import { type Answer, isYes, negatedAnswer } from '../type/answers.ts';
import { unfolded } from '../type/computed-types.ts';
import {
  argumentVariance,
  argumentVariances,
  childVariances,
  type FormVariance,
} from '../type/form-variance.ts';
import {
  type AnyType,
  type Constraint,
  membersOf,
  parameterType,
  type Type,
} from '../type/index.ts';
import { qualifierMeet } from '../type/mark-orders.ts';
import { isPrimitive, literalType, neverType, noneType } from '../type/primitives.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { normalizedMembers } from '../type/union-members.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { componentOf } from './descriptors.ts';
import { mergedByInclusion, withoutWithin } from './inclusion.ts';
import { byKey } from './keys.ts';
import { areDisjoint, emptyTogether, equivalent, isBelow, isEmpty } from './questions.ts';
import { sampleIn } from './samples.ts';

/** Whether `type` may hold `none`: `type & None` isn't empty. */
export function mayBeNone(type: Type, rules: AlgebraRules): Answer {
  return negatedAnswer(areDisjoint(type, noneType, rules));
}

/**
 * The union of `members` in its normal form: flattened, then the rules-free core
 * (../type/union-members.ts), then every member below another merged into it (Rule 4), an
 * equivalent one into the first listed (inclusion.ts); never a union of fewer than two members.
 */
export function unionOf(members: readonly Type[], rules: AlgebraRules): Type {
  const core = normalizedMembers(members.flatMap(unionMembers), typeReading);
  return folded(coreUnionOf(mergedByInclusion(core, rules)));
}

/** The members `type` gives a union: a union's own, those of the union a recursive type is. */
function unionMembers(type: Type): readonly Type[] {
  const value = unfolded(type);
  return value.kind === 'union' ? value.members : [type];
}

/** `T | None`, which `T?` is (§4.2). */
export function optionalOf(type: Type, rules: AlgebraRules): Type {
  return unionOf([type, noneType], rules);
}

/** What `type` holds beside `none`: `type - None`. */
export function presentPart(type: Type, rules: AlgebraRules): Type {
  return differenceOf(type, noneType, rules);
}

/** The values of both `first` and `second` (the banner); `Never` for none. */
export function meetOf(first: Type, second: Type, rules: AlgebraRules): Type {
  return meetOfAll([first, second], rules);
}

/** The values of every one of `parts`, at least one, reduced as the banner says. */
export function meetOfAll(parts: readonly Type[], rules: AlgebraRules): Type {
  const flat = distinctItems(
    parts.flatMap((part) => (part.kind === 'meet' ? part.parts : [part])),
    sameNormalForm,
  );
  const settled = flat.find((part) => part.kind === 'error' || isPrimitive(part, 'Never'));
  const [only] = flat;
  if (settled !== undefined || flat.length === 1) {
    return settled ?? only ?? neverType;
  }
  const others = (part: Type) => flat.filter((each) => each !== part);
  const union = flat.find((part) => unionMembers(part).length > 1);
  if (union !== undefined) {
    const each = unionMembers(union).map((member) => meetOfAll([member, ...others(union)], rules));
    return unionOf(each, rules);
  }
  const difference = flat.find((part) => part.kind === 'difference');
  if (difference?.kind === 'difference') {
    return differenceOf(
      meetOfAll([difference.of, ...others(difference)], rules),
      difference.minus,
      rules,
    );
  }
  // Atoms of two components share no value, which asks nothing of a part, not even of a recursive
  // reference still closing (recursion.ts).
  const components = new Set(flat.map(componentOf));
  if (!components.has(undefined) && components.size > 1) {
    return neverType;
  }
  const kept = withoutWithin(flat, (part, other) => isYes(isBelow(other, part, rules)));
  if (kept.length === 1) {
    return kept[0] as Type;
  }
  if (isYes(emptyTogether(kept, [], rules))) {
    return neverType;
  }
  for (const [index, part] of kept.entries()) {
    for (const other of kept.slice(index + 1)) {
      const reduced = reducedMeet(part, other, rules);
      if (reduced !== undefined) {
        return meetOfAll(
          [reduced, ...kept.filter((each) => each !== part && each !== other)],
          rules,
        );
      }
    }
  }
  return {
    kind: 'meet',
    parts: kept,
  };
}

/**
 * The meet of two concrete types of one component, built from their parts' meets at each
 * position's variance; undefined where they don't reduce so (two instantiations of one trait in
 * two `any` types, two function types of different packs, a part not decided yet).
 */
function reducedMeet(first: Type, second: Type, rules: AlgebraRules): Type | undefined {
  if (first.kind === 'any' && second.kind === 'any') {
    return anyOf([...first.constraints, ...second.constraints], rules);
  }
  if (first.kind !== second.kind || componentOf(first) !== componentOf(second)) {
    return undefined;
  }
  switch (first.kind) {
    case 'nominal':
      return metChildren(first, second, argumentVariances(first, rules), rules);
    case 'function':
      // Two packs are type parameters: their meet is one only where they are one.
      return second.kind === 'function' &&
        (first.pack === undefined ||
          (second.pack !== undefined && sameNormalForm(first.pack, second.pack)))
        ? metChildren(first, second, childVariances(first), rules)
        : undefined;
    case 'tuple':
    case 'anonymous':
      return metChildren(first, second, childVariances(first), rules);
    default:
      return undefined;
  }
}

/**
 * `first` rebuilt from the meets of its parts and `second`'s, one arity, at each position's
 * variance, written through no alias; undefined where some position's meet can't be built now.
 */
function metChildren(
  first: Type,
  second: Type,
  variances: readonly FormVariance[],
  rules: AlgebraRules,
): Type | undefined {
  const others = typeChildren(second);
  const met = typeChildren(first).map((child, index) =>
    metAt(variances[index] ?? argumentVariance(undefined), [child, others[index] ?? child], rules),
  );
  return met.every((each) => each !== undefined) ? withTypeChildren(first, met) : undefined;
}

/** The meet of `types` at a position of `variance`; undefined where it can't be built now. */
function metAt(
  variance: FormVariance,
  types: readonly Type[],
  rules: AlgebraRules,
): Type | undefined {
  const [first = neverType] = types;
  switch (variance.kind) {
    case 'covariant':
      return meetOfAll(types, rules);
    case 'contravariant':
      return unionOf(types, rules);
    case 'ordered':
      return qualifierMeet(variance.order, types, sameNormalForm);
    case 'futureValue':
      // A future of `Never` is one of every future of its kind (Rule 14.6).
      return (
        types.find((each) => isPrimitive(each, 'Never')) ?? metAt({ kind: 'same' }, types, rules)
      );
    default:
      return types.every((each) => isYes(equivalent(each, first, rules))) ? first : undefined;
  }
}

/**
 * `any(…)` of `constraints` (§8.3): a set of them, each once, a constraint the others imply dropped
 * (`traitImplies`), so `any(X & Y)` and `any(Y & X)` are one type; kept in the order written, which
 * of two implying each other stays decided in the listing order (keys.ts).
 */
export function anyOf(
  constraints: readonly Constraint[],
  rules: Pick<TypeRules, 'traitImplies'>,
): AnyType {
  const written = distinctItems(constraints, sameConstraint);
  const listed = [...written].sort((one, other) => byKey(anyOfTrait(one), anyOfTrait(other)));
  const kept = new Set(listed);
  for (const constraint of listed) {
    const others = [...kept].filter((each) => each !== constraint);
    if (others.length > 0 && isYes(rules.traitImplies(others, constraint))) {
      kept.delete(constraint);
    }
  }
  return { kind: 'any', constraints: written.filter((constraint) => kept.has(constraint)) };
}

/** `any(…)` of `constraint` alone: a set of one, which `anyOf` keeps as it is. */
export function anyOfTrait(constraint: Constraint): AnyType {
  return { kind: 'any', constraints: [constraint] };
}

/**
 * `constraint`, met by `on`, as `any` takes it (§8.3): an argument that is `on` itself is the
 * trait's own `Self`, so each type `on` may become reads it alike.
 */
export function traitAsAny(constraint: Constraint, on: Type): AnyType {
  const self = parameterType(constraint.trait);
  const typeArguments = constraint.arguments.map((each) =>
    sameNormalForm(each, on) ? self : each,
  );
  return anyOfTrait({ trait: constraint.trait, arguments: typeArguments });
}

/** The one trait of `through`, an `any` type of one trait as `traitAsAny` makes it. */
export function soleConstraint(through: AnyType): Constraint {
  const [constraint, ...others] = through.constraints;
  return constraint !== undefined && others.length === 0
    ? constraint
    : unreachable(`${typeText(through)} is used through as one trait.`);
}

/**
 * The values of `of` that aren't values of `minus`, a union of types a test can tell apart (the
 * banner): `Never` where `of` is below it, `of` where they share none, each member of a union
 * apart, else a difference of `of` and the members of `minus` overlapping it.
 */
export function differenceOf(of: Type, minus: Type, rules: AlgebraRules): Type {
  if (of.kind === 'error' || isPrimitive(minus, 'Never')) {
    return of;
  }
  if (minus.kind === 'error' || isPrimitive(of, 'Never')) {
    return minus.kind === 'error' ? minus : neverType;
  }
  if (of.kind === 'difference') {
    return differenceOf(of.of, unionOf([of.minus, minus], rules), rules);
  }
  if (isYes(isBelow(of, minus, rules))) {
    return neverType;
  }
  if (isYes(areDisjoint(of, minus, rules))) {
    return of;
  }
  const members = isPrimitive(of, 'Bool')
    ? [literalType(true), literalType(false)]
    : unionMembers(of);
  if (members.length > 1) {
    return unionOf(
      members.map((member) => differenceOf(member, minus, rules)),
      rules,
    );
  }
  const left = unionOf(
    membersOf(minus).filter((member) => !isYes(areDisjoint(of, member, rules))),
    rules,
  );
  if (!isTestable(left)) {
    unreachable(`A test can't tell ${typeText(left)} apart, so nothing is left without it.`);
  }
  return { kind: 'difference', of, minus: left };
}

/**
 * Whether a test of a value can tell the values of `type` apart on their own, so a difference may
 * leave them out (Rule 6, §11.3): a literal, a primitive, a nominal type by its name with no type
 * arguments, as a pattern names it, an `any` type, the error type, and tuples and unions of these.
 * An instance's arguments are no test: `Int? - Array<Int>` is an error. A union's instances are
 * told apart as its members, so `differenceOf` asks it only of what is left of `minus` once those
 * are taken out: `Box<String>` is what `Box<Int> | Box<String>` holds without `Box<Int>`.
 * Resolving a written `-` checks it (`written/`); narrowing builds only these.
 */
export function isTestable(type: Type): boolean {
  switch (type.kind) {
    case 'union':
      return type.members.every(isTestable);
    case 'tuple':
      return type.elements.every(isTestable);
    case 'nominal':
      return type.arguments.length === 0;
    case 'primitive':
    case 'literal':
    case 'any':
    case 'error':
      return true;
    default:
      return false;
  }
}

/**
 * A value of `type`, as the one-value type naming it (a literal, `None`, `Unit`, a tuple of these),
 * for a message; undefined where it holds none, or none such a type names (Rule 1).
 */
export function sampleOf(type: Type, rules: AlgebraRules): Type | undefined {
  return isYes(isEmpty(type, rules)) ? undefined : sampleIn([type], []);
}
