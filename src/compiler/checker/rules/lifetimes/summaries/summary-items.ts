/**
 * The items a summary lists (summary.ts, design.md §5.3): the effects, result relations,
 * requirements, cycles and conversions a call applies, and each one's identity. Each key is equal
 * exactly for items a summary tells alike, its types by spelling (a result taken over keeps every
 * node its types name), so a summary dedupes and orders its lists by them and the analysis
 * collecting a body's items dedupes by them too: one identity per item.
 */

import { typeKeys } from '../../../types/identity/type-keys.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';
import { exactInputKey, type Input } from '../input.ts';

/** A call making `from` reach `to`, or only what `to` reaches (`inside`). */
export interface Effect {
  readonly from: Input;
  readonly to: Input;
  readonly inside: boolean;
}

/** How a call's result relates to one of its inputs. */
export interface ResultRelation {
  readonly input: Input;
  readonly relation: 'reaches' | 'reachedBy' | 'aliases' | 'shares';
}

/**
 * A pair that must not hold when the function is called: `value` may not reach or be what
 * `holder` holds (`reach`), since the body writes it there; or the two may share nothing
 * (`share`), since code the body runs unseen reaches one and the body relies on its not reaching
 * the other (unseen/index.ts).
 */
export interface Requirement {
  readonly kind: 'reach' | 'share';
  readonly holder: Input;
  readonly value: Input;
  readonly holderType: Type;
  /**
   * The type of what is written, which may be narrower than `value`'s: a pair its types can't
   * close is no cycle. Undefined where it has no recorded type: any value.
   */
  readonly valueType: Type | undefined;
  /**
   * Where the write lands when `holder` is a parameter taken by `&`: in the caller's place itself
   * (`r = v`, `xs.push(v)`), or behind a handle the value there holds (`r->next = v`). Any other
   * holder is a value whose handles the write lands behind; or, `reached`, behind a handle it may
   * only reach, through a part no input names (a recursive group's, one a call read out): `value`
   * may then share nothing with `holder`.
   */
  readonly lands: 'place' | 'behind' | 'reached';
}

/**
 * How `requirement`'s pair may break: `value` reaching or being what `holder` holds (`reach`), or
 * the two sharing anything (`share`), as a separation or a write landing behind what `holder` only
 * reaches does.
 */
export function pairKind(requirement: Pick<Requirement, 'kind' | 'lands'>): Requirement['kind'] {
  return requirement.lands === 'reached' ? 'share' : requirement.kind;
}

/**
 * A cycle a function's writes close whatever values its inputs are, for each instantiation to
 * decide (design.md §5.3): one only where a value of a type of `through` may reach or be a
 * `holder` (`reach`), or share with one (`share`), and a value of each of `sources`, what the
 * value written came from, may too; holding a disposable where `deciding` may reach one.
 */
export interface TypedCycle {
  readonly holder: Type;
  readonly through: readonly Type[];
  readonly sources: readonly Type[];
  readonly kind: Requirement['kind'];
  readonly deciding: Type;
}

/** `cycle`, each of its types mapped by `map`. */
export function mappedCycle(cycle: TypedCycle, map: (type: Type) => Type): TypedCycle {
  return {
    holder: map(cycle.holder),
    through: cycle.through.map(map),
    sources: cycle.sources.map(map),
    kind: cycle.kind,
    deciding: map(cycle.deciding),
  };
}

/** A value put into an `any`: the `any` type, and the value's own type. */
export interface Conversion {
  readonly to: AnyType;
  readonly member: Type;
}

const spelled = typeKeys.spelledKey;

/** The identity of an effect. */
export const effectKey = (effect: Effect) =>
  `${exactInputKey(effect.from)} ${exactInputKey(effect.to)} ${effect.inside}`;
/** The identity of a result's relation to an input. */
export const relationKey = (relation: ResultRelation) =>
  `${exactInputKey(relation.input)} ${relation.relation}`;
/** What two requirements alike but for the type of what is written share. */
export const requirementPlaceKey = (requirement: Requirement) =>
  [
    requirement.kind,
    requirement.lands,
    exactInputKey(requirement.holder),
    exactInputKey(requirement.value),
    spelled(requirement.holderType),
  ].join(' ');
/** The identity of a requirement. */
export const requirementKey = (requirement: Requirement) =>
  `${requirementPlaceKey(requirement)} ${requirement.valueType === undefined ? '' : spelled(requirement.valueType)}`;
/** The identity of a cycle an instantiation decides. */
export const cycleKey = (cycle: TypedCycle) =>
  [cycle.kind, spelled(cycle.holder), spelled(cycle.deciding)]
    .concat(cycle.through.map(spelled), '|', cycle.sources.map(spelled))
    .join(' ');
/** The identity of a conversion an instantiation names witnesses for. */
export const conversionKey = (conversion: Conversion) =>
  `${spelled(conversion.to)} ${spelled(conversion.member)}`;
