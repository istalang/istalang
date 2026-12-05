/**
 * A condition on one subject (proposal 22, Rule 2), in normal form: the one record every site's
 * bound resolves to, a type parameter's, an associated type requirement's, a shape entry's, so a
 * question about a bound has one value to ask and the four functions over it
 * (docs/work/type-conditions/contract.md) one input.
 *
 * - Disjunctive normal form: an `or` of `and`s. `and` distributes over `or`; alternatives are kept
 *   once each by key, in the order written, which an `or` case binds by; the key sorts them. The
 *   alternatives fixing the subject to one type are then one, the `or` of what they ask beside its
 *   `rest` (./normal-condition.ts), which every constructor reads distributed again.
 * - One representation per meaning: `unconstrained` is one empty conjunction, an unmeetable
 *   condition none; no condition is ever undefined.
 * - Built only here (`conditionOf`, `eitherOf`, `conditionChanged` and what builds on them), so every invariant holds
 *   wherever a condition comes from: resolved, substituted, or read off what a type is known to
 *   meet. `conditionOf` joins conditions, distributed, and relations given in part, so `and` of
 *   conditions, one relation and a conjunction breaking the normal form all build through it.
 * - Folding: several `memberOf` or `within` meet into one; several shapes meet into one, an entry
 *   asking what each shape asks of its field (its own entry, or its `[_]` where it names none); the
 *   error type absorbs an `exactly`, since a mistake says nothing more; two different `exactly` are
 *   unmeetable. Emptiness beyond that is the resolver's to ask of the algebra, never decided here.
 * - A shape declaration's entries name its `Self` for the struct type meeting it, kept open in the
 *   shape (`Shape.self`) until a subject replaces it (`shapeOnSubject`); two shapes met into one
 *   share the first's.
 * - Traits are kept once each in the order written, which is the order their witnesses are found
 *   and indexed in (surface/calls/call-requirements.ts); the key sorts them, as `A & B` and `B & A`
 *   are one condition.
 * - A key is meaning, its types keyed in normal form (`byMeaning`); a spelled key
 *   (`sameConditionSpelled`, `spelledSorted`) keeps aliases where reuse and messages need them.
 */

import { distinctItems } from '../../../../../foundation/structures/equality.ts';
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { meetOf } from '../../algebra/index.ts';
import { sameNormalForm, sameTraitBound } from '../../identity/identity.ts';
import { type Substitution, substitute } from '../../parts/substitution.ts';
import type {
  Condition,
  ConditionPart,
  ConditionVariable,
  Conjunction,
  Relations,
  Shape,
  ShapeEntry,
} from '../../type/conditions/conditions.ts';
import { emptyConjunction } from '../../type/conditions/conditions.ts';
import { inFieldOrder } from '../../type/fields/field-order.ts';
import { parameterType, type Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { exactRelations, isWithin } from '../implication.ts';
import { distributedConjunction, distributedOf } from '../reading/distributed.ts';
import { guaranteedBy, shapeEntryOf } from '../reading/guarantees.ts';
import { byMeaning, shapeKey } from './keys.ts';
import { keyedCondition, normalCondition } from './normal-condition.ts';

/** Met by every type: nothing asked. */
export const unconstrained: Condition = keyedCondition([emptyConjunction]);

/**
 * How many alternatives a written condition may have, its groups distributed (§8.5). An `and`
 * multiplies alternatives, exponentially in its groups, so past this `conditionOf` meets the part
 * that would cross it by what all of that part's alternatives guarantee: a weaker condition, flagged
 * `tooLarge`, which the site writing it reports (constructs/declarations/conditions/reading.ts). One
 * combined from others, never written, is only known less precisely, which admits no wrong use. An
 * `or` adds alternatives, never multiplies them, so `eitherOf` keeps every one.
 */
export const mostAlternatives = 256;

/** `parts` joined by `and`, in normal form; past `mostAlternatives`, weakened (the note above). */
export function conditionOf(parts: readonly ConditionPart[], rules: TypeRules): Condition {
  let alternatives: readonly (Conjunction | undefined)[] = [emptyConjunction];
  let tooLarge = false;
  for (const part of parts) {
    const written: readonly Relations[] =
      'alternatives' in part ? distributedOf(part) : distributedConjunction(part);
    const distributes = alternatives.length * written.length <= mostAlternatives;
    const rights = !distributes && 'alternatives' in part ? [guaranteedBy(part)] : written;
    tooLarge ||= !distributes || ('tooLarge' in part && part.tooLarge === true);
    alternatives = alternatives.flatMap((left) =>
      rights.map((right) => joined(left, right, rules)),
    );
  }
  const built = alternatives.filter((each) => each !== undefined);
  return flagged(normalCondition(built, rules), tooLarge || built.some(holdsTooLarge));
}

/** `conditions` joined by `or`: met where any is; flagged where one of them is. */
export function eitherOf(conditions: readonly Condition[], rules: TypeRules): Condition {
  return flagged(
    normalCondition(
      conditions.flatMap((each) => distributedOf(each)),
      rules,
    ),
    conditions.some((each) => each.tooLarge),
  );
}

/** `condition`, flagged `tooLarge` where `tooLarge` holds. */
function flagged(condition: Condition, tooLarge: boolean): Condition {
  return tooLarge ? { ...condition, tooLarge: true } : condition;
}

/** Whether a shape `conjunction` asks met another into an entry past `mostAlternatives`. */
function holdsTooLarge({ shape }: Conjunction): boolean {
  return (
    shape !== undefined &&
    [...shape.entries.map((entry) => entry.condition), shape.others].some(
      (condition) => condition?.tooLarge === true,
    )
  );
}

/** Each of `condition`'s alternatives as a condition of its own: what a subject meeting it meets. */
export function alternativesOf(condition: Condition): readonly Condition[] {
  const alternatives = distributedOf(condition);
  return alternatives.length < 2
    ? [condition]
    : alternatives.map((alternative) => keyedCondition([alternative]));
}

/** Every variable `condition`'s alternatives find, each once. */
export function variablesOf(condition: Condition): readonly ConditionVariable[] {
  const byVariable = new Map<ConditionVariable['variable'], ConditionVariable>();
  for (const each of distributedOf(condition).flatMap((conjunction) => conjunction.variables)) {
    byVariable.set(each.variable, each);
  }
  return [...byVariable.values()];
}

/** `condition` with `substitution` applied to every type it holds, normalized again. */
export function substituteCondition(
  condition: Condition,
  substitution: Substitution,
  rules: TypeRules,
): Condition {
  return substitution.size === 0
    ? condition
    : conditionTypesMapped(condition, (type) => substitute(type, substitution, rules), rules);
}

/**
 * `condition` with `map` applied to every type it holds, its traits' arguments and its variables'
 * conditions included, normalized again: substitution, and an instantiation rebuilding each type.
 */
export function conditionTypesMapped(
  condition: Condition,
  map: (type: Type) => Type,
  rules: TypeRules,
): Condition {
  const type = (each: Type | undefined) => (each === undefined ? undefined : map(each));
  return conditionChanged(
    condition,
    (conjunction) => ({
      memberOf: type(conjunction.memberOf),
      within: type(conjunction.within),
      exactly: type(conjunction.exactly),
      traits: conjunction.traits.map((bound) => ({
        trait: bound.trait,
        arguments: bound.arguments.map(map),
      })),
      shape:
        conjunction.shape &&
        shapeConditionsMapped(
          conjunction.shape,
          (entry) => conditionTypesMapped(entry, map, rules),
          rules,
        ),
      variables: conjunction.variables.map((each) => ({
        ...each,
        condition: conditionTypesMapped(each.condition, map, rules),
      })),
    }),
    rules,
  );
}

/**
 * A shape of `entries` and `others`, in normal form: one entry per field, in name order, and no
 * `[_]` where it asks nothing; its entries naming `self`'s `Self` for the type meeting it, if given.
 * A field's entries met into one keep the first one's `declared`.
 */
export function shapeOf(
  entries: readonly ShapeEntry[],
  others: Condition | undefined,
  rules: TypeRules,
  self?: ShapeDeclaration,
): Shape {
  const byField = new Map<string, ShapeEntry>();
  for (const entry of entries) {
    const before = byField.get(entry.field);
    byField.set(
      entry.field,
      before === undefined
        ? entry
        : {
            ...before,
            condition: conditionOf([before.condition, entry.condition], rules),
            declared: before.declared ?? entry.declared,
          },
    );
  }
  const normal = inFieldOrder([...byField].map(([name, entry]) => ({ name, entry }))).map(
    ({ entry }) => entry,
  );
  // `[_]` asking nothing is no `[_]`: one spelling, one key.
  const asked = others?.key === unconstrained.key ? undefined : others;
  let key: string | undefined;
  return {
    entries: normal,
    others: asked,
    self,
    get key() {
      key ??= shapeKey({ entries: normal, others: asked }, byMeaning);
      return key;
    },
  };
}

/** `condition` with each alternative changed by `change`, its variables kept, normalized again. */
export function conditionChanged(
  condition: Condition,
  change: (conjunction: Conjunction) => Conjunction,
  rules: TypeRules,
): Condition {
  return normalCondition(
    distributedOf(condition).flatMap(
      (conjunction) => conditionOf([change(conjunction)], rules).alternatives,
    ),
    rules,
  );
}

/** `left` and `right` at once; undefined where no type meets both. */
function joined(
  left: Conjunction | undefined,
  right: Relations,
  rules: TypeRules,
): Conjunction | undefined {
  if (left === undefined) {
    return undefined;
  }
  const exactly = bothExactly(left.exactly, right.exactly);
  if (exactly === 'unmeetable') {
    return undefined;
  }
  const met = (first: Type | undefined, second: Type | undefined) =>
    first === undefined || second === undefined ? (first ?? second) : meetOf(first, second, rules);
  return folded(
    {
      memberOf: met(left.memberOf, right.memberOf),
      within: met(left.within, right.within),
      exactly,
      traits: distinctItems([...left.traits, ...(right.traits ?? [])], sameTraitBound),
      shape:
        left.shape === undefined || right.shape === undefined
          ? (left.shape ?? right.shape)
          : bothShapes(left.shape, right.shape, rules),
      variables: distinctItems(
        [...left.variables, ...(right.variables ?? [])],
        (first, second) => first.variable === second.variable,
      ),
    },
    rules,
  );
}

/**
 * `conjunction` without a relation another of its relations implies: `in U` and `within V` beside
 * an exact type that is one of `U`'s members and within `V`, and `within V` beside `in U` where `U`
 * is within `V`. Once all are closed, an exact type outside them meets nothing.
 */
function folded(conjunction: Conjunction, rules: TypeRules): Conjunction | undefined {
  const { exactly, memberOf, within } = conjunction;
  if (exactly !== undefined && exactly.kind !== 'error') {
    const relations = exactRelations(exactly, { memberOf, within }, rules);
    if (relations === undefined) {
      return conjunction;
    }
    return relations ? { ...conjunction, memberOf: undefined, within: undefined } : undefined;
  }
  return memberOf !== undefined && within !== undefined && isWithin(memberOf, within, rules)
    ? { ...conjunction, within: undefined }
    : conjunction;
}

/** One `exactly` for two: the error type absorbs either; two different types meet in no type. */
function bothExactly(
  first: Type | undefined,
  second: Type | undefined,
): Type | undefined | 'unmeetable' {
  if (first === undefined || second === undefined) {
    return first ?? second;
  }
  if (first.kind === 'error' || second.kind === 'error') {
    return first.kind === 'error' ? first : second;
  }
  return sameNormalForm(first, second) ? first : 'unmeetable';
}

/**
 * The shape both `first` and `second` ask: each field either names, asked what each asks of it (its
 * entry, or its `[_]` where it names none); the others asked both `[_]`s.
 */
function bothShapes(first: Shape, oneOf: Shape, rules: TypeRules): Shape {
  // Both are met by one subject, so the second's `Self` is the first's.
  const second =
    first.self === undefined ? oneOf : shapeOnSubject(oneOf, parameterType(first.self), rules);
  const asked = (shape: Shape, field: string): readonly Condition[] => {
    const entry = shapeEntryOf(shape, field);
    if (entry !== undefined) {
      return [entry.condition];
    }
    return shape.others === undefined ? [] : [shape.others];
  };
  const fields = [...new Set([...first.entries, ...second.entries].map((each) => each.field))];
  const entries = fields.map((field) => ({
    field,
    condition: conditionOf([...asked(first, field), ...asked(second, field)], rules),
    declared: shapeEntryOf(first, field)?.declared ?? shapeEntryOf(second, field)?.declared,
  }));
  const others =
    first.others === undefined || second.others === undefined
      ? (first.others ?? second.others)
      : conditionOf([first.others, second.others], rules);
  return shapeOf(entries, others, rules, first.self ?? second.self);
}

/**
 * `shape` with `change` applied to each entry's condition and its others', normalized again; its
 * entries naming `self`'s `Self`, its own unless given.
 */
export function shapeConditionsMapped(
  shape: Shape,
  change: (condition: Condition) => Condition,
  rules: TypeRules,
  self: ShapeDeclaration | undefined = shape.self,
): Shape {
  return shapeOf(
    shape.entries.map((entry) => ({ ...entry, condition: change(entry.condition) })),
    shape.others && change(shape.others),
    rules,
    self,
  );
}

/**
 * `shape` met by `subject`: the `Self` its entries name replaced by it (proposal 22, Rule 1). A
 * subject that is another shape's `Self` leaves it naming that one.
 */
export function shapeOnSubject(shape: Shape, subject: Type, rules: TypeRules): Shape {
  if (shape.self === undefined) {
    return shape;
  }
  const substitution: Substitution = new Map([[shape.self, subject]]);
  const standing =
    subject.kind === 'parameter' &&
    subject.memberOf === undefined &&
    subject.declaration.kind === 'ShapeDeclaration'
      ? subject.declaration
      : undefined;
  return shapeConditionsMapped(
    shape,
    (condition) => substituteCondition(condition, substitution, rules),
    rules,
    standing,
  );
}
