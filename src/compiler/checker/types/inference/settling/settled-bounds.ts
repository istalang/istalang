/**
 * A parameter's bounds as settling reads them (settle.ts): with what the parameters they mention
 * settled to substituted, a type argument's lower bounds joined with the literals written open in
 * them as their bases (fillings.ts); and with what the parameters related to it settled to.
 */

import { noSubstitution, type Substitution, substitute } from '../../parts/substitution.ts';
import { type OpenKey, standingParameter } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import {
  asLower,
  type Bound,
  handedAcross,
  isAnonymousStruct,
  type Related,
  type VariableBounds,
} from '../variable-bounds.ts';
import type { CallVariables } from '../variables.ts';
import { writtenJoinOf } from './fillings.ts';

/** What reading a parameter's bounds asks of the inference settling it. */
interface BoundsReading {
  readonly rules: TypeRules;
  readonly boundsOf: (parameter: OpenKey) => VariableBounds;
  readonly callOf: (parameter: OpenKey) => CallVariables | undefined;
}

/**
 * `parameter`'s bounds with what is `settled` substituted into each; a type argument's lower ones
 * `joined` with the literals written open in them as their bases (fillings.ts `writtenJoinOf`).
 */
export function closedBounds(
  parameter: OpenKey,
  settled: Substitution,
  { boundsOf, rules }: BoundsReading,
): VariableBounds {
  const bounds = boundsOf(parameter);
  if (settled === noSubstitution || settled.size === 0) {
    return bounds;
  }
  const closed = <Each extends Bound>(bound: Each): Each => ({
    ...bound,
    type: substitute(bound.type, settled, rules),
  });
  const written =
    standingParameter(parameter) === undefined
      ? undefined
      : writtenJoinOf(settled, boundsOf, rules);
  return {
    equal: bounds.equal === undefined ? undefined : closed(bounds.equal),
    lower: bounds.lower.map((bound) => ({
      ...closed(bound),
      joined: written?.(bound.type),
    })),
    upper: bounds.upper.map(closed),
    converting: bounds.converting,
  };
}

/**
 * `bounds` with what the parameters related to it settled to, so one bounded only by another, as a
 * call's parameter type passed where a joined call's is (design.md §4), settles from it: a related
 * parameter below gives a lower bound, one above an upper bound, made by its own call, so one of
 * another call's is what consumes it; one a condition relates gives it as `related`, as the bound
 * store hands bounds across that relation. One below holding struct literals alone hands what it
 * settled to on as their anonymous struct (`isAnonymousStruct`), a type of no declaration's own
 * (§5.2).
 */
export function withRelatives(
  bounds: VariableBounds,
  related: Related,
  {
    settled,
    callOf,
    boundsOf,
  }: Pick<BoundsReading, 'callOf' | 'boundsOf'> & { readonly settled: Substitution },
): VariableBounds {
  const { below, above } = related;
  // One that couldn't be settled hands nothing on: the error type would silence what disagrees.
  const settledOf = (relations: Related['below']) =>
    [...relations].flatMap(([key, made]): readonly (readonly [OpenKey, Bound])[] => {
      const type = settled.get(key);
      return type === undefined || type.kind === 'error'
        ? []
        : [[key, handedAcross({ type, source: 'match', by: callOf(key) }, made)]];
    });
  return {
    ...bounds,
    lower: [
      ...bounds.lower,
      ...settledOf(below).map(([key, bound]) => ({
        ...asLower(bound),
        isAnonymousStruct: holdsLiteralsAlone(boundsOf(key)),
      })),
    ],
    upper: [...bounds.upper, ...settledOf(above).map(([, bound]) => bound)],
  };
}

/**
 * Whether `bounds` hold nothing but struct literals' anonymous structs, so what their variable
 * settles to is one too, a type of no declaration's own (§5.2).
 */
function holdsLiteralsAlone({ equal, lower, upper }: VariableBounds): boolean {
  return (
    equal === undefined && upper.length === 0 && lower.length > 0 && lower.every(isAnonymousStruct)
  );
}
