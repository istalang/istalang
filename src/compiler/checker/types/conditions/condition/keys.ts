/**
 * A condition's and a shape's keys (./index.ts): meaning, each type keyed in normal form, or as
 * spelled where reuse across revisions and messages need the spelling. Traits and alternatives sort
 * in a key of meaning, as `A & B` and `B & A` are one condition, and keep their written order as
 * spelled.
 */

import { boundKeyOf, typeKeys } from '../../identity/type-keys.ts';
import type {
  Condition,
  ConditionVariable,
  Conjunction,
  Shape,
} from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';

/** How a key keys each type in it, and whether it sorts traits and alternatives. */
export interface KeyStyle {
  readonly type: (type: Type) => string;
  readonly sorted: boolean;
}

/** A key of meaning: types in normal form, traits and alternatives sorted. */
export const byMeaning: KeyStyle = { type: typeKeys.typeKey, sorted: true };

/** A key as spelled: aliases and the order traits and alternatives are written in kept. */
export const asSpelled: KeyStyle = { type: typeKeys.spelledKey, sorted: false };

/** A shape's or a goal's key for reuse: its types spelled, traits and alternatives sorted. */
export const spelledSorted: KeyStyle = { type: typeKeys.spelledKey, sorted: true };

/** Whether two conditions are the same as spelled, for an entry's reuse across revisions. */
export function sameConditionSpelled(first: Condition, second: Condition): boolean {
  return conditionKey(first, asSpelled) === conditionKey(second, asSpelled);
}

export function conditionKey(
  { alternatives }: Pick<Condition, 'alternatives'>,
  style: KeyStyle,
): string {
  const keys = alternatives.map((each) => conjunctionKey(each, style));
  return `(${(style.sorted ? keys.toSorted() : keys).join('|')})`;
}

export function conjunctionKey(conjunction: Conjunction, style: KeyStyle): string {
  const relation = (word: string, type: Type | undefined) =>
    type === undefined ? '' : `${word} ${style.type(type)};`;
  const traits = conjunction.traits.map((bound) =>
    boundKeyOf(bound, typeKeys.identityOf, style.type),
  );
  const variable = (each: ConditionVariable) =>
    `$${typeKeys.identityOf(each.variable)}:${conditionKey(each.condition, style)}`;
  return [
    relation('in', conjunction.memberOf),
    relation('within', conjunction.within),
    relation('exactly', conjunction.exactly),
    `[${(style.sorted ? traits.toSorted() : traits).join('&')}]`,
    conjunction.shape === undefined ? '' : shapeKey(conjunction.shape, style),
    ...conjunction.variables.map(variable),
  ].join('');
}

export function shapeKey(
  { entries, others }: Pick<Shape, 'entries' | 'others'>,
  style: KeyStyle,
): string {
  const entry = (field: string, condition: Condition) =>
    `${field}:${conditionKey(condition, style)}`;
  return `{${[
    ...entries.map((each) => entry(each.field, each.condition)),
    ...(others === undefined ? [] : [entry('[_]', others)]),
  ].join(',')}}`;
}
