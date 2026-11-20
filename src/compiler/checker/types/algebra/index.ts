/**
 * Proposal 21's algebra: a type is the set of its values, and every question about types is one of
 * emptiness (Rule 1, questions.ts). This is its constructors' surface, and lowering's: the normal
 * forms, a value's layout, its samples and the constructors exhaustiveness splits it into.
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
 * - What a value is laid out as drops its differences (`withoutDifferences`): a value of `A - P`
 *   has `A`'s layout (Rule 6), which lowering's edge applies once.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { memo } from '../../../../foundation/structures/memo.ts';
import { folded } from '../identity/folding.ts';
import { sameConstraint, sameNormalForm, typeReading } from '../identity/identity.ts';
import { mapRecursive } from '../identity/recursive-types.ts';
import { type Answer, negatedAnswer } from '../type/answers.ts';
import { unfolded } from '../type/computed-types.ts';
import { argumentVariance, type FormVariance, formVariance } from '../type/form-variance.ts';
import { functionType } from '../type/function-types.ts';
import { type AnyType, type Constraint, membersOf, nominalType, type Type } from '../type/index.ts';
import { type QualifierOrder, qualifierMeet } from '../type/mark-orders.ts';
import { isPrimitive, literalType, neverType, noneType, tupleType } from '../type/primitives.ts';
import { isLeafType, typeChildren, withChildrenAsWritten } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { normalizedMembers, unionOfNormalized } from '../type/union-members.ts';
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
 * equivalent one into the first written; never a union of fewer than two members.
 */
export function unionOf(members: readonly Type[], rules: AlgebraRules): Type {
  const core = normalizedMembers(members.flatMap(unionMembers), typeReading, noAbsorbing);
  return folded(unionOfNormalized(mergedByInclusion(core, rules)));
}

/** The core's rules: inclusion, not the core, merges into an `any` member here. */
const noAbsorbing = { absorbs: () => false };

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
  return meetAll([first, second], rules);
}

/** The values of every one of `parts`, reduced as the banner says. */
function meetAll(parts: readonly Type[], rules: AlgebraRules): Type {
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
    const each = unionMembers(union).map((member) => meetAll([member, ...others(union)], rules));
    return unionOf(each, rules);
  }
  const difference = flat.find((part) => part.kind === 'difference');
  if (difference?.kind === 'difference') {
    return differenceOf(
      meetAll([difference.of, ...others(difference)], rules),
      difference.minus,
      rules,
    );
  }
  const kept = withoutWithin(flat, (part, other) => isBelow(other, part, rules).kind === 'yes');
  if (kept.length === 1) {
    return kept[0] as Type;
  }
  if (emptyTogether(kept, [], rules).kind === 'yes') {
    return neverType;
  }
  for (const [index, part] of kept.entries()) {
    for (const other of kept.slice(index + 1)) {
      const reduced = reducedMeet(part, other, rules);
      if (reduced !== undefined) {
        return meetAll([reduced, ...kept.filter((each) => each !== part && each !== other)], rules);
      }
    }
  }
  return {
    kind: 'meet',
    parts: [...kept].sort(byKey),
  };
}

/**
 * The meet of two concrete types of one component, built from their parts' meets at each
 * position's variance; undefined where they don't reduce so (two instantiations of one trait in
 * two `any` types, two function types of different packs, a part not decided yet).
 */
function reducedMeet(first: Type, second: Type, rules: AlgebraRules): Type | undefined {
  if (first.kind !== second.kind || componentOf(first) !== componentOf(second)) {
    return undefined;
  }
  const meet = meetsByKind[first.kind as keyof typeof meetsByKind] as
    | ((one: Type, other: Type, rules: AlgebraRules) => Type | undefined)
    | undefined;
  return meet?.(first, second, rules);
}

/** Two types of one kind and component, met part by part. */
type KindMeet<Kind extends Type['kind']> = (
  first: Extract<Type, { readonly kind: Kind }>,
  second: Extract<Type, { readonly kind: Kind }>,
  rules: AlgebraRules,
) => Type | undefined;

/** How two types of each kind built from parts meet (`reducedMeet`). */
const meetsByKind: {
  readonly [Kind in 'nominal' | 'tuple' | 'anonymous' | 'function' | 'any']: KindMeet<Kind>;
} = {
  nominal: (first, second, rules) => {
    const variances = rules.varianceOf(first.entity.declaration);
    const met = first.arguments.map((argument, index) =>
      metAt(argumentVariance(variances[index]), [argument, second.arguments[index] as Type], rules),
    );
    return met.every((each) => each !== undefined) ? nominalType(first.entity, met) : undefined;
  },
  tuple: (first, second, rules) =>
    tupleType(
      first.elements.map((element, index) =>
        meetOf(element, second.elements[index] as Type, rules),
      ),
    ),
  anonymous: (first, second, rules) => ({
    ...first,
    alias: undefined,
    fields: first.fields.map((field, index) => ({
      ...field,
      type: meetOf(field.type, second.fields[index]?.type ?? field.type, rules),
    })),
  }),
  function: (first, second, rules) => {
    const parameters = first.parameters.map((parameter, index) => {
      const type = metAt(
        formVariance.parameter,
        [parameter.type, second.parameters[index]?.type ?? parameter.type],
        rules,
      );
      return type === undefined ? undefined : { ...parameter, type };
    });
    const result = metAt(formVariance.result, [first.result, second.result], rules);
    // Two packs are type parameters: their meet is one only where they are one.
    const apartPacks =
      first.pack !== undefined &&
      (second.pack === undefined || !sameNormalForm(first.pack, second.pack));
    if (apartPacks || result === undefined || !parameters.every((each) => each !== undefined)) {
      return;
    }
    const ordered = (variance: { readonly order: QualifierOrder }, marks: readonly Type[]) =>
      qualifierMeet(variance.order, marks, sameNormalForm);
    return functionType({
      ...first,
      parameters,
      result,
      mark: ordered(formVariance.mark, [first.mark, second.mark]),
      send: ordered(formVariance.send, [first.send, second.send]),
      alias: undefined,
    });
  },
  any: (first, second, rules) => {
    const traits = new Set(first.constraints.map(({ trait }) => trait));
    return second.constraints.some(({ trait }) => traits.has(trait))
      ? undefined
      : anyOf([...first.constraints, ...second.constraints], rules);
  },
};

/** The meet of `types` at a position of `variance`; undefined where it can't be built now. */
function metAt(
  variance: FormVariance,
  types: readonly Type[],
  rules: AlgebraRules,
): Type | undefined {
  const [first = neverType] = types;
  switch (variance.kind) {
    case 'covariant':
      return meetAll(types, rules);
    case 'contravariant':
      return unionOf(types, rules);
    case 'ordered':
      return qualifierMeet(variance.order, types, sameNormalForm);
    default:
      return types.every((each) => equivalent(each, first, rules).kind === 'yes')
        ? first
        : undefined;
  }
}

/**
 * `any(…)` of `constraints` (§8.3): a set of them, ordered by key and each once, a constraint the
 * others imply dropped (`traitImplies`), so `any(X & Y)` and `any(Y & X)` are one type.
 */
export function anyOf(
  constraints: readonly Constraint[],
  rules: Pick<TypeRules, 'traitImplies'>,
): AnyType {
  const alone = (constraint: Constraint): AnyType => ({ kind: 'any', constraints: [constraint] });
  const sorted = [...distinctItems(constraints, sameConstraint)].sort((one, other) =>
    byKey(alone(one), alone(other)),
  );
  const kept = [...sorted];
  for (const constraint of sorted) {
    const others = kept.filter((each) => each !== constraint);
    if (others.length > 0 && rules.traitImplies(others, constraint)) {
      kept.splice(kept.indexOf(constraint), 1);
    }
  }
  return { kind: 'any', constraints: kept };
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
  if (isBelow(of, minus, rules).kind === 'yes') {
    return neverType;
  }
  if (areDisjoint(of, minus, rules).kind === 'yes') {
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
  const overlapping = membersOf(minus).filter(
    (member) => areDisjoint(of, member, rules).kind !== 'yes',
  );
  return { kind: 'difference', of, minus: unionOf(overlapping, rules) };
}

/** Whether each type holds a difference at any depth. */
const differencesHeld = new WeakMap<Type, boolean>();

/** Whether `type` is, or is built from, a difference. */
function holdsDifference(type: Type): boolean {
  if (type.kind === 'difference') {
    return true;
  }
  return (
    !isLeafType(type) && memo(differencesHeld, type, () => typeChildren(type).some(holdsDifference))
  );
}

/**
 * The type a value of `type` is laid out as: every `A - P` read as `A` (Rule 6), unions and meets
 * built again, so `Int - 1 | Int` lays out as `Int`; `type` itself where it holds no difference.
 */
export function withoutDifferences(type: Type, rules: TypeRules): Type {
  if (!holdsDifference(type)) {
    return type;
  }
  const strip = (each: Type) => withoutDifferences(each, rules);
  switch (type.kind) {
    case 'difference':
      return strip(type.of);
    case 'union':
      return unionOf(type.members.map(strip), rules);
    case 'meet':
      return meetAll(type.parts.map(strip), rules);
    case 'recursive':
      return mapRecursive(type, strip, rules);
    default:
      return withChildrenAsWritten(type, typeChildren(type).map(strip));
  }
}

/**
 * A value of `type`, as the one-value type naming it (a literal, `None`, `Unit`, a tuple of these),
 * for a message; undefined where it holds none, or none such a type names (Rule 1).
 */
export function sampleOf(type: Type, rules: AlgebraRules): Type | undefined {
  return isEmpty(type, rules).kind === 'yes' ? undefined : sampleIn([type], []);
}
