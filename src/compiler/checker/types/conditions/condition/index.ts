/**
 * A condition on one subject (proposal 22, Rule 2), in normal form: the one record every site's
 * bound resolves to, a type parameter's, an associated type requirement's, a shape entry's, so a
 * question about a bound has one value to ask and the four functions over it
 * (docs/work/type-conditions/contract.md) one input.
 *
 * - Disjunctive normal form: an `or` of `and`s. `and` distributes over `or`; alternatives are kept
 *   once each by key, in the order written, which an `or` case binds by; the key sorts them.
 * - One representation per meaning: `unconstrained` is one empty conjunction, an unmeetable
 *   condition none; no condition is ever undefined.
 * - Built only here (`conditionOf`, `eitherOf`, `conditionChanged` and what builds on them), so every invariant holds
 *   wherever a condition comes from: resolved, substituted, or read off what a type is known to
 *   meet. A part that is itself a condition is distributed, so `and` of conditions is `conditionOf`
 *   too.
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
 * - A key is meaning, its types keyed in normal form (`conditionKey` with `typeKey`); a spelled key
 *   (`spelledKey`) keeps aliases and written order where reuse and messages need the spelling.
 */

import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { meetOf } from '../../algebra/index.ts';
import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import { typeKeys } from '../../identity/type-keys.ts';
import { type Substitution, substitute } from '../../parts/substitution.ts';
import type {
  Condition,
  ConditionPart,
  ConditionVariable,
  Conjunction,
  Shape,
  ShapeEntry,
} from '../../type/conditions/conditions.ts';
import { emptyConjunction } from '../../type/conditions/conditions.ts';
import { inFieldOrder } from '../../type/fields/field-order.ts';
import { parameterType, type Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { exactRelations, isWithin } from '../implication.ts';
import { shapeKey } from './keys.ts';
import { keyedCondition, normalCondition } from './normal-condition.ts';

/** Met by every type: nothing asked. */
export const unconstrained: Condition = keyedCondition([emptyConjunction]);

/** `parts` joined by `and`, in normal form. */
export function conditionOf(parts: readonly ConditionPart[], rules: TypeRules): Condition {
  let alternatives: readonly (Conjunction | undefined)[] = [emptyConjunction];
  for (const part of parts) {
    if (part.kind === 'condition') {
      alternatives = alternatives.flatMap((left) =>
        part.condition.alternatives.map((right) => joined(left, right, rules)),
      );
    } else {
      alternatives = alternatives.map((left) => joined(left, conjunctionOf(part), rules));
    }
  }
  return normalCondition(
    alternatives.filter((each) => each !== undefined),
    rules,
  );
}

/** `conditions` joined by `or`: met where any is. */
export function eitherOf(conditions: readonly Condition[], rules: TypeRules): Condition {
  return normalCondition(
    conditions.flatMap((each) => each.alternatives),
    rules,
  );
}

/** Each of `condition`'s alternatives as a condition of its own: what a subject meeting it meets. */
export function alternativesOf(condition: Condition): readonly Condition[] {
  return condition.alternatives.length < 2
    ? [condition]
    : condition.alternatives.map((alternative) => keyedCondition([alternative]));
}

/** Every variable `condition`'s alternatives find, each once. */
export function variablesOf(condition: Condition): readonly ConditionVariable[] {
  const byVariable = new Map<ConditionVariable['variable'], ConditionVariable>();
  for (const each of condition.alternatives.flatMap((conjunction) => conjunction.variables)) {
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
            condition: conditionOf(
              [
                { kind: 'condition', condition: before.condition },
                { kind: 'condition', condition: entry.condition },
              ],
              rules,
            ),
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
      key ??= shapeKey(normal, asked, typeKeys.typeKey);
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
    condition.alternatives.flatMap(
      (conjunction) => conditionOfConjunction(change(conjunction), rules).alternatives,
    ),
    rules,
  );
}

/** `conjunction`, which may break the normal form, as a condition in it. */
export function conditionOfConjunction(conjunction: Conjunction, rules: TypeRules): Condition {
  return conditionOf(conjunctionParts(conjunction), rules);
}

/** The parts `conjunction` joins, as `conditionOf` takes them. */
function conjunctionParts(conjunction: Conjunction): readonly ConditionPart[] {
  return [
    ...typeParts('memberOf', conjunction.memberOf),
    ...typeParts('within', conjunction.within),
    ...typeParts('exactly', conjunction.exactly),
    ...conjunction.traits.map((bound) => ({ kind: 'trait' as const, bound })),
    ...(conjunction.shape === undefined
      ? []
      : [{ kind: 'shape' as const, shape: conjunction.shape }]),
    ...conjunction.variables.map((variable) => ({ kind: 'variable' as const, variable })),
  ];
}

function typeParts(
  kind: 'memberOf' | 'within' | 'exactly',
  type: Type | undefined,
): readonly ConditionPart[] {
  return type === undefined ? [] : [{ kind, type }];
}

function conjunctionOf(part: Exclude<ConditionPart, { kind: 'condition' }>): Conjunction {
  switch (part.kind) {
    case 'memberOf':
      return { ...emptyConjunction, memberOf: part.type };
    case 'within':
      return { ...emptyConjunction, within: part.type };
    case 'exactly':
      return { ...emptyConjunction, exactly: part.type };
    case 'trait':
      return { ...emptyConjunction, traits: [part.bound] };
    case 'variable':
      return { ...emptyConjunction, variables: [part.variable] };
    default:
      return { ...emptyConjunction, shape: part.shape };
  }
}

/** Both conjunctions at once; undefined where no type meets both. */
function joined(
  left: Conjunction | undefined,
  right: Conjunction,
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
      traits: [
        ...left.traits,
        ...right.traits.filter((trait) => !left.traits.some((each) => sameConstraint(each, trait))),
      ],
      shape:
        left.shape === undefined || right.shape === undefined
          ? (left.shape ?? right.shape)
          : bothShapes(left.shape, right.shape, rules),
      variables: [
        ...left.variables,
        ...right.variables.filter(
          (variable) => !left.variables.some((each) => each.variable === variable.variable),
        ),
      ],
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
  const entryOf = (shape: Shape, field: string) =>
    shape.entries.find((each) => each.field === field);
  const asked = (shape: Shape, field: string): readonly Condition[] => {
    const entry = entryOf(shape, field);
    if (entry !== undefined) {
      return [entry.condition];
    }
    return shape.others === undefined ? [] : [shape.others];
  };
  const fields = [...new Set([...first.entries, ...second.entries].map((each) => each.field))];
  const both = (conditions: readonly Condition[]) =>
    conditionOf(
      conditions.map((condition) => ({ kind: 'condition' as const, condition })),
      rules,
    );
  const entries = fields.map((field) => ({
    field,
    condition: both([...asked(first, field), ...asked(second, field)]),
    declared: (entryOf(first, field) ?? entryOf(second, field))?.declared,
  }));
  const others =
    first.others === undefined || second.others === undefined
      ? (first.others ?? second.others)
      : both([first.others, second.others]);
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
