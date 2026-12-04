/**
 * A condition on one subject (proposal 22, Rule 2), in normal form: the one record every site's
 * bound resolves to, a type parameter's, an associated type requirement's, a shape entry's, so a
 * question about a bound has one value to ask and the four functions over it
 * (docs/work/type-conditions/contract.md) one input.
 *
 * - Disjunctive normal form: an `or` of `and`s. `and` distributes over `or`; alternatives are kept
 *   once each by key, in key order.
 * - One representation per meaning: `unconstrained` is one empty conjunction, an unmeetable
 *   condition none; no condition is ever undefined.
 * - Built only here (`conditionOf`, `eitherOf`, `substituteCondition`, `withVariables`), so every invariant holds
 *   wherever a condition comes from: resolved, substituted, or read off what a type is known to
 *   meet. A part that is itself a condition is distributed, so `and` of conditions is `conditionOf`
 *   too.
 * - Folding: several `memberOf` or `within` meet into one; several shapes meet into one, an entry
 *   asking what each shape asks of its field (its own entry, or its `[_]` where it names none); the
 *   error type absorbs an `exactly`, since a mistake says nothing more; two different `exactly` are
 *   unmeetable. Emptiness beyond that is the resolver's to ask of the algebra, never decided here.
 * - Traits are kept once each in the order written, which is the order their witnesses are found
 *   and indexed in (surface/calls/call-requirements.ts); the key sorts them, as `A & B` and `B & A`
 *   are one condition.
 * - A key is meaning, its types keyed in normal form (`conditionKey` with `typeKey`); a spelled key
 *   (`spelledKey`) keeps aliases and written order where reuse and messages need the spelling.
 */

import { meetOf } from '../../algebra/index.ts';
import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import { typeKeys } from '../../identity/type-keys.ts';
import { type Substitution, substitute, substituteConstraint } from '../../parts/substitution.ts';
import type {
  Condition,
  ConditionPart,
  ConditionVariable,
  Conjunction,
  Shape,
  ShapeEntry,
} from '../../type/conditions.ts';
import { inFieldOrder } from '../../type/fields/field-order.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { conjunctionImplies, exactRelations, isWithin, recordImplying } from '../implication.ts';
import { emptyConjunction } from '../reading/guarantees.ts';
import { conditionKey, conjunctionKey, shapeKey } from './keys.ts';

/** Met by every type: nothing asked. */
export const unconstrained: Condition = withKey([emptyConjunction], []);

/** `parts` joined by `and`, in normal form. */
export function conditionOf(parts: readonly ConditionPart[], rules: TypeRules): Condition {
  let alternatives: readonly (Conjunction | undefined)[] = [emptyConjunction];
  const variables: ConditionVariable[] = [];
  for (const part of parts) {
    if (part.kind === 'condition') {
      variables.push(...part.condition.variables);
      alternatives = alternatives.flatMap((left) =>
        part.condition.alternatives.map((right) => joined(left, right, rules)),
      );
    } else {
      alternatives = alternatives.map((left) => joined(left, conjunctionOf(part), rules));
    }
  }
  return finished(
    alternatives.filter((each) => each !== undefined),
    variables,
    rules,
  );
}

/** `conditions` joined by `or`: met where any is. */
export function eitherOf(conditions: readonly Condition[], rules: TypeRules): Condition {
  return finished(
    conditions.flatMap((each) => each.alternatives),
    conditions.flatMap((each) => each.variables),
    rules,
  );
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
  const substituted = rebuilt(condition, rules, (conjunction) => ({
    memberOf: type(conjunction.memberOf),
    within: type(conjunction.within),
    exactly: type(conjunction.exactly),
    traits: conjunction.traits.map((bound) => ({
      trait: bound.trait,
      arguments: bound.arguments.map(map),
    })),
    shape:
      conjunction.shape === undefined ? undefined : shapeTypesMapped(conjunction.shape, map, rules),
  }));
  return finished(
    substituted.alternatives,
    condition.variables.map((each) => ({
      ...each,
      condition: conditionTypesMapped(each.condition, map, rules),
    })),
    rules,
  );
}

/** `condition` finding `variables` too (`infer V`): a type match case's pattern. */
export function withVariables(
  condition: Condition,
  variables: readonly ConditionVariable[],
  rules: TypeRules,
): Condition {
  return variables.length === 0
    ? condition
    : finished(condition.alternatives, [...condition.variables, ...variables], rules);
}

/** A shape of `entries` and `others`, in normal form: one entry per field, in name order. */
export function shapeOf(
  entries: readonly ShapeEntry[],
  others: Condition | undefined,
  rules: TypeRules,
): Shape {
  const byField = new Map<string, Condition>();
  for (const { field, condition } of entries) {
    const before = byField.get(field);
    byField.set(
      field,
      before === undefined
        ? condition
        : conditionOf(
            [
              { kind: 'condition', condition: before },
              { kind: 'condition', condition },
            ],
            rules,
          ),
    );
  }
  const normal = inFieldOrder([...byField].map(([name, condition]) => ({ name, condition }))).map(
    ({ name, condition }) => ({ field: name, condition }),
  );
  let key: string | undefined;
  return {
    entries: normal,
    others,
    get key() {
      key ??= shapeKey(normal, others, typeKeys.typeKey);
      return key;
    },
  };
}

/**
 * `condition` met by `self`: its own traits' `Self` replaced by it, as an entry's traits are written
 * over their trait's own `Self` (each field being its own type); its shape's entries keep theirs.
 */
export function onSubject(condition: Condition, self: Type, rules: TypeRules): Condition {
  return rebuilt(condition, rules, (conjunction) => ({
    ...conjunction,
    traits: conjunction.traits.map((trait) =>
      substituteConstraint(trait, new Map([[trait.trait, self]]), rules),
    ),
  }));
}

/** `condition` ranging over `union` in place of the union it asks one member of. */
export function ranging(condition: Condition, union: Type, rules: TypeRules): Condition {
  return rebuilt(condition, rules, (conjunction) => ({ ...conjunction, memberOf: union }));
}

/** `condition` with each alternative changed by `change`, normalized again. */
function rebuilt(
  condition: Condition,
  rules: TypeRules,
  change: (conjunction: Conjunction) => Conjunction,
): Condition {
  return finished(
    condition.alternatives.flatMap(
      (conjunction) => conditionOf(conjunctionParts(change(conjunction)), rules).alternatives,
    ),
    condition.variables,
    rules,
  );
}

/** The parts `conjunction` joins, as `conditionOf` takes them. */
export function conjunctionParts(conjunction: Conjunction): readonly ConditionPart[] {
  return [
    ...typeParts('memberOf', conjunction.memberOf),
    ...typeParts('within', conjunction.within),
    ...typeParts('exactly', conjunction.exactly),
    ...conjunction.traits.map((bound) => ({ kind: 'trait' as const, bound })),
    ...(conjunction.shape === undefined
      ? []
      : [{ kind: 'shape' as const, shape: conjunction.shape }]),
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
      return { traits: [], memberOf: part.type };
    case 'within':
      return { traits: [], within: part.type };
    case 'exactly':
      return { traits: [], exactly: part.type };
    case 'trait':
      return { traits: [part.bound] };
    default:
      return { traits: [], shape: part.shape };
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
function bothShapes(first: Shape, second: Shape, rules: TypeRules): Shape {
  const asked = (shape: Shape, field: string): readonly Condition[] => {
    const entry = shape.entries.find((each) => each.field === field);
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
  }));
  const others =
    first.others === undefined || second.others === undefined
      ? (first.others ?? second.others)
      : both([first.others, second.others]);
  return shapeOf(entries, others, rules);
}

function shapeTypesMapped(shape: Shape, map: (type: Type) => Type, rules: TypeRules): Shape {
  return shapeOf(
    shape.entries.map((entry) => ({
      field: entry.field,
      condition: conditionTypesMapped(entry.condition, map, rules),
    })),
    shape.others === undefined ? undefined : conditionTypesMapped(shape.others, map, rules),
    rules,
  );
}

/**
 * A condition of `alternatives`, each kept once by key, in key order, with its key; one another
 * implies from the record alone adds no type beside it and goes: `A & B or A` is `A`.
 */
function finished(
  alternatives: readonly Conjunction[],
  variables: readonly ConditionVariable[],
  rules: TypeRules,
): Condition {
  if (alternatives.length === 1 && alternatives[0] !== undefined) {
    return withKey([alternatives[0]], variables);
  }
  const byKey = new Map<string, Conjunction>();
  for (const alternative of alternatives) {
    const key = conjunctionKey(alternative, typeKeys.typeKey, true);
    if (!byKey.has(key)) {
      byKey.set(key, alternative);
    }
  }
  const implying = recordImplying(rules);
  const implies = (first: Conjunction, second: Conjunction) =>
    conjunctionImplies(first, second, implying);
  // Of two alternatives implying each other, the one first by key stays: one key per meaning holds
  // but for traits one implies of another, as a supertrait (tracker Q182).
  const absorbed = ([key, alternative]: readonly [string, Conjunction]) =>
    [...byKey].some(
      ([other, general]) =>
        other !== key &&
        implies(alternative, general) &&
        (other < key || !implies(general, alternative)),
    );
  const kept = [...byKey]
    .filter((entry) => !absorbed(entry))
    .toSorted(([first], [second]) => (first < second ? -1 : 1));
  return withKey(
    kept.map(([, alternative]) => alternative),
    variables,
  );
}

function withKey(
  normal: readonly Conjunction[],
  variables: readonly ConditionVariable[],
): Condition {
  let key: string | undefined;
  return {
    alternatives: normal,
    variables,
    // Keyed once asked: most conditions are read, never compared.
    get key() {
      key ??= conditionKey(normal, variables, typeKeys.typeKey, true);
      return key;
    },
  };
}
