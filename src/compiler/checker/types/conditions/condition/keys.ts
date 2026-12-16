/**
 * A condition's and a shape's keys (./index.ts): meaning, each type keyed in normal form, or as
 * spelled where reuse across revisions and messages need the spelling, the nodes it names among it,
 * so an entry taken over never keeps an earlier tree's. Traits and alternatives sort in a key of
 * meaning, as `A & B` and `B & A` are one condition, and keep their written order as spelled.
 */

import { typeKeys } from '../../identity/type-keys/index.ts';
import { boundKeyOf } from '../../identity/type-keys/structure.ts';
import type {
  Alternative,
  Condition,
  ConditionVariable,
  Conjunction,
  FieldSource,
  Shape,
} from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';

/**
 * How a key keys each type in it, where each field it reads was declared (`source`), and whether it
 * sorts traits and alternatives.
 */
export interface KeyStyle {
  readonly type: (type: Type) => string;
  readonly source: (declared: FieldSource | undefined) => string;
  readonly sorted: boolean;
}

/** A key of meaning: types in normal form, no field's declaration, traits and alternatives sorted. */
export const byMeaning: KeyStyle = { type: typeKeys.typeKey, source: () => '', sorted: true };

/** A key as spelled: aliases, fields' declarations and the written order of traits and alternatives. */
const asSpelled: KeyStyle = {
  type: typeKeys.spelledKey,
  source: typeKeys.sourceKey,
  sorted: false,
};

/** A shape's or a goal's key for reuse: everything spelled, traits and alternatives sorted. */
export const spelledSorted: KeyStyle = { ...asSpelled, sorted: true };

/** Whether two conditions are the same as spelled, for an entry's reuse across revisions. */
export function sameConditionSpelled(first: Condition, second: Condition): boolean {
  return conditionKey(first, asSpelled) === conditionKey(second, asSpelled);
}

/**
 * A condition of `normal`, alternatives already in normal form: the constructor's last step, and
 * how implication asks one alternative of a condition as a condition, with nothing to normalize.
 */
export function keyedCondition(normal: readonly Alternative[]): Condition {
  let key: string | undefined;
  return {
    alternatives: normal,
    // Keyed once asked: most conditions are read, never compared.
    get key() {
      key ??= conditionKey({ alternatives: normal }, byMeaning);
      return key;
    },
  };
}

function conditionKey({ alternatives }: Pick<Condition, 'alternatives'>, style: KeyStyle): string {
  const keys = alternatives.map((each) => alternativeKey(each, style));
  return `(${(style.sorted ? keys.toSorted() : keys).join('|')})`;
}

export function alternativeKey(alternative: Alternative, style: KeyStyle): string {
  return 'rest' in alternative
    ? `exactly ${style.type(alternative.exactly)};${conditionKey(alternative.rest, style)}`
    : conjunctionKey(alternative, style);
}

function conjunctionKey(conjunction: Conjunction, style: KeyStyle): string {
  const relation = (word: string, type: Type | undefined) =>
    type === undefined ? '' : `${word} ${style.type(type)};`;
  const traits = conjunction.traits.map((bound) =>
    boundKeyOf(bound, typeKeys.identityOf, style.type, style.source),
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
  const entry = (field: string, condition: Condition, declared?: FieldSource) =>
    `${field}${style.source(declared)}:${conditionKey(condition, style)}`;
  return `{${[
    ...entries.map((each) => entry(each.field, each.condition, each.declared)),
    ...(others === undefined ? [] : [entry('[_]', others)]),
  ].join(',')}}`;
}
