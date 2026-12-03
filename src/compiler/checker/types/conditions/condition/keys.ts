/**
 * A condition's and a shape's keys (./index.ts): meaning, each type keyed in normal form, or as
 * spelled where reuse across revisions and messages need the spelling. Traits sort in a key of
 * meaning, as `A & B` and `B & A` are one condition, and keep their written order as spelled.
 */

import { typeKeys } from '../../identity/type-keys.ts';
import type {
  Condition,
  ConditionVariable,
  Conjunction,
  Shape,
  ShapeEntry,
} from '../../type/conditions.ts';
import type { Type } from '../../type/index.ts';

/** How a type is keyed in a key: by meaning, or as spelled. */
type TypeKey = (type: Type) => string;

/** `condition`'s key with its types spelled, aliases and the order traits are written in kept. */
function spelledKey(condition: Condition): string {
  return conditionKey(condition.alternatives, condition.variables, typeKeys.spelledKey, false);
}

/** Whether two conditions are the same as spelled, for an entry's reuse across revisions. */
export function sameConditionSpelled(first: Condition, second: Condition): boolean {
  return spelledKey(first) === spelledKey(second);
}

export function conditionKey(
  alternatives: readonly Conjunction[],
  variables: readonly ConditionVariable[],
  key: TypeKey,
  sortTraits: boolean,
): string {
  const ofVariables = variables.map(
    (each) =>
      `$${typeKeys.identityOf(each.variable)}:${conditionKey(each.condition.alternatives, each.condition.variables, key, sortTraits)}`,
  );
  return `(${alternatives.map((each) => conjunctionKey(each, key, sortTraits)).join('|')})${ofVariables.join('')}`;
}

export function conjunctionKey(
  conjunction: Conjunction,
  key: TypeKey,
  sortTraits: boolean,
): string {
  const relation = (word: string, type: Type | undefined) =>
    type === undefined ? '' : `${word} ${key(type)};`;
  const traits = conjunction.traits.map(
    (trait) => `${typeKeys.identityOf(trait.trait)}<${trait.arguments.map(key).join(',')}>`,
  );
  const { shape } = conjunction;
  return [
    relation('in', conjunction.memberOf),
    relation('within', conjunction.within),
    relation('exactly', conjunction.exactly),
    `[${(sortTraits ? traits.toSorted() : traits).join('&')}]`,
    shape === undefined ? '' : shapeKey(shape.entries, shape.others, key, sortTraits),
  ].join('');
}

/** `shape`'s key, each type in it keyed by `key`: its spelled key where what is kept is spelled. */
export function shapeKeyedBy(shape: Shape, key: TypeKey): string {
  return shapeKey(shape.entries, shape.others, key);
}

export function shapeKey(
  entries: readonly ShapeEntry[],
  others: Condition | undefined,
  key: TypeKey,
  sortTraits = true,
): string {
  const entry = (field: string, condition: Condition) =>
    `${field}:${conditionKey(condition.alternatives, condition.variables, key, sortTraits)}`;
  return `{${[
    ...entries.map((each) => entry(each.field, each.condition)),
    ...(others === undefined ? [] : [entry('[_]', others)]),
  ].join(',')}}`;
}
