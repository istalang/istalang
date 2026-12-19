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
 * - The `None` helpers own optional construction, the present part, possible absence and
 *   guaranteed admission of none.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { folded } from '../identity/folding.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { distinctTraitBounds } from '../identity/trait-bound-sets.ts';
import { type Answer, mustHold, negatedAnswer } from '../type/answers.ts';
import {
  argumentVariance,
  argumentVariances,
  childVariances,
  type FormVariance,
  sameArity,
} from '../type/form-variance.ts';
import { passingsMet } from '../type/functions/function-types.ts';
import {
  type AnyType,
  anyOfTrait,
  membersOf,
  type TraitBound,
  type Type,
  typeParameterOf,
} from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { isPrimitive, neverType, noneType } from '../type/primitives.ts';
import { unfolded } from '../type/recursive-types.ts';
import type { Trait } from '../type/traits/trait.ts';
import { tupleElements } from '../type/tuples.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { componentOf } from './emptiness/descriptors.ts';
import { mergedUnionOf, withoutWithin } from './inclusion.ts';
import { byKey } from './keys.ts';
import { sampleIn } from './patterns/samples.ts';
import { areDisjoint, emptyTogether, equivalent, isBelow, isEmpty } from './questions.ts';

/** Whether `type` may hold `none`: `type & None` isn't empty. */
export function mayBeNone(type: Type, rules: AlgebraRules): Answer {
  return negatedAnswer(areDisjoint(type, noneType, rules));
}

/** Whether `none` belongs to `type` in every instantiation, including a generic one. */
export function admitsNone(type: Type, rules: AlgebraRules): Answer {
  return isBelow(noneType, type, rules);
}

/**
 * The union of what `answer` gives for each of `items`, as a value of one is a value of one of
 * theirs (a union's field, the value behind a union of handles); undefined where it gives one none.
 */
export function unionOfEach<Item>(
  items: readonly Item[],
  answer: (item: Item) => Type | undefined,
  rules: AlgebraRules,
): Type | undefined {
  const answers = items.map(answer);
  return answers.every((each) => each !== undefined) ? unionOf(answers, rules) : undefined;
}

/**
 * The union of `members` in its normal form (inclusion.ts `mergedUnionOf`), a recursive type's
 * union flattened into it; never a union of fewer than two members.
 */
export function unionOf(members: readonly Type[], rules: AlgebraRules): Type {
  return folded(mergedUnionOf(members.flatMap(unionMembers), rules));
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
  // reference still closing (recursion/index.ts).
  const components = new Set(flat.map(componentOf));
  if (!components.has(undefined) && components.size > 1) {
    return neverType;
  }
  const kept = withoutWithin(flat, (part, other) => mustHold(isBelow(other, part, rules), 'fails'));
  if (kept.length === 1) {
    return kept[0] as Type;
  }
  if (mustHold(emptyTogether(kept, [], rules), 'fails')) {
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
    return anyOf([...first.traitBounds, ...second.traitBounds], rules);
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
        sameArity(first, second) &&
        (first.pack === undefined ||
          (second.pack !== undefined && sameNormalForm(first.pack, second.pack)))
        ? passingsMet(metChildren(first, second, childVariances(first), rules), second)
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
    case 'futureValue':
      // A future of `Never` is one of every future of its kind (Rule 14.6).
      return (
        types.find((each) => isPrimitive(each, 'Never')) ?? metAt({ kind: 'same' }, types, rules)
      );
    default:
      return types.every((each) => mustHold(equivalent(each, first, rules), 'fails'))
        ? first
        : undefined;
  }
}

/**
 * `any(…)` of `traitBounds` (§8.3): a set of them, each once, a trait bound the others imply
 * dropped (`traitImplies`) unless another is held through it, so `any(X & Y)` and `any(Y & X)` are one type; kept in the order
 * written, which of two implying each other stays decided in the listing order (keys.ts).
 */
export function anyOf(
  traitBounds: readonly TraitBound[],
  rules: Pick<TypeRules, 'traitImplies'>,
): AnyType {
  const written = distinctTraitBounds(traitBounds);
  const listed = [...written].sort((one, other) => byKey(anyOfTrait(one), anyOfTrait(other)));
  const kept = new Set(listed);
  // A trait others are held through names them as written, so it stays, though it asks nothing
  // of its own beyond them (§8.2).
  const extending = new Set<Trait>(written.flatMap((each) => each.through ?? []));
  for (const traitBound of listed.filter((each) => !extending.has(each.trait))) {
    const others = [...kept].filter((each) => each !== traitBound);
    if (others.length > 0 && mustHold(rules.traitImplies(others, traitBound), 'fails')) {
      kept.delete(traitBound);
    }
  }
  return { kind: 'any', traitBounds: written.filter((traitBound) => kept.has(traitBound)) };
}

/**
 * The values of `of` that aren't values of `minus` (the banner): what a test tells apart where it
 * is written or narrowed (`isTestable`), anything an instantiation or inference makes of a type
 * parameter there (§4.2): `Never` where `of` is below it, `of` where they share none, each member
 * of a union apart, else a difference of `of` and the members of `minus` overlapping it.
 */
export function differenceOf(of: Type, given: Type, rules: AlgebraRules): Type {
  const minus = takenOutOf(of, given, rules);
  if (of.kind === 'error' || isPrimitive(minus, 'Never')) {
    return of;
  }
  if (minus.kind === 'error' || isPrimitive(of, 'Never')) {
    return minus.kind === 'error' ? minus : neverType;
  }
  if (of.kind === 'difference') {
    return differenceOf(of.of, unionOf([of.minus, minus], rules), rules);
  }
  if (mustHold(isBelow(of, minus, rules), 'fails')) {
    return neverType;
  }
  if (mustHold(areDisjoint(of, minus, rules), 'fails')) {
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
  return { kind: 'difference', of, minus: unionOf(membersSharing(of, minus, rules), rules) };
}

/**
 * What taking `taken` out of `of` leaves out of it, `differenceOf`'s right side in normal form: a
 * meet's parts every value of `of` already holds dropped (`A - (A & B)` is `A - B`), so a pattern
 * taking `T & None` of a `T` takes `None` of it.
 */
export function takenOutOf(of: Type, taken: Type, rules: AlgebraRules): Type {
  const members = membersOf(taken);
  if (!members.some((member) => member.kind === 'meet')) {
    return taken;
  }
  const narrowing = (part: Type) => !mustHold(isBelow(of, part, rules), 'fails');
  const each = members.map((member) => {
    if (member.kind !== 'meet') {
      return member;
    }
    const parts = member.parts.filter(narrowing);
    return parts.length === 0 ? of : meetOfAll(parts, rules);
  });
  return unionOf(each, rules);
}

/**
 * The members of `taking` sharing a value with `part`: what a difference of `part` leaves out, and
 * what a pattern or a difference takes of it
 * (../../constructs/patterns/exhaustiveness/constructors-of.ts `constructorsTaken`).
 */
export function membersSharing(part: Type, taking: Type, rules: AlgebraRules): readonly Type[] {
  return membersOf(taking).filter((member) => !mustHold(areDisjoint(part, member, rules), 'fails'));
}

/**
 * The members of `declared` a value of `value` assigned to it may be, as in TypeScript: of a
 * union, those it shares a value with, each whole, since the value is converted into the member it
 * lands in (`let x: Int? = 5` holds an `Int`). Of any other type, or where no member shares a value
 * with it, so that it was converted into one no type says (`const x: Float? = 3`), the type
 * itself (`const u: U = fn() -> Int: 1` holds a `U`).
 */
export function membersHolding(declared: Type, value: Type, rules: AlgebraRules): Type {
  const sharing = declared.kind === 'union' ? membersSharing(value, declared, rules) : [];
  return sharing.length === 0 ? declared : unionOf(sharing, rules);
}

/**
 * Whether a test of a value can tell the values of `type` apart on their own, so a difference may
 * leave them out (Rule 6, §11.3): a literal, a primitive, a nominal type by its name with no type
 * arguments, as a pattern names it, a type parameter, tested for the type each instantiation gives
 * it, an `any` type, the error type, and tuples and unions of these. An instance's arguments are no
 * test: `Int? - Array<Int>` is an error, but a union's instances are told apart as its members:
 * `(Box<Int> | Box<String>) - Box<Int>` is `Box<String>`. Resolving a written `-` checks it
 * (`written/`) and narrowing builds only these; `differenceOf` keeps any right side, since an
 * instantiation or inference may make a type parameter one no test tells apart.
 */
export function isTestable(type: Type): boolean {
  switch (type.kind) {
    case 'union':
      return type.members.every(isTestable);
    case 'tuple':
      return type.elements.every(isTestable);
    case 'nominal':
      return type.arguments.length === 0;
    case 'parameter':
      return typeParameterOf(type) !== undefined;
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
  return mustHold(isEmpty(type, rules), 'fails') ? undefined : sampleIn([type], []);
}

/**
 * Whether a test tells the values of `type` apart now (`isTestable`): one holding a type parameter,
 * as a member or a tuple's item, tests what each instantiation gives it, so takes nothing until
 * then (§11.3). A parameter inside an `any` type's trait bounds isn't looked for: such a type
 * takes the values that meet it whatever the instantiation, and whether a type meets it waits on
 * one (resolution/conformance/trait-objects.ts `membership`).
 */
export function isTestedNow(type: Type): boolean {
  return isTestable(type) && !holdsParameter(type);
}

function holdsParameter(type: Type): boolean {
  return membersOf(type).some(
    (member) => member.kind === 'parameter' || (tupleElements(member) ?? []).some(holdsParameter),
  );
}
