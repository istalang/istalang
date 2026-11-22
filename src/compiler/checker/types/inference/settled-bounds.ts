/**
 * A parameter's bounds as settling reads them (settle.ts): with what the parameters they mention
 * settled to substituted, a type argument's lower bounds joined with the literals written open in
 * them as their bases (fillings.ts); and with what the parameters related to it settled to.
 */

import { noSubstitution, type Substitution, substitute } from '../parts/substitution.ts';
import { type OpenKey, standingParameter } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { withWrittenBases } from './fillings.ts';
import type { Bound, Related, VariableBounds } from './variable-bounds.ts';
import type { CallVariables } from './variables.ts';

/** What reading a parameter's bounds asks of the inference settling it. */
interface BoundsReading {
  readonly rules: TypeRules;
  readonly boundsOf: (parameter: OpenKey) => VariableBounds;
  readonly callOf: (parameter: OpenKey) => CallVariables | undefined;
}

/**
 * `parameter`'s bounds with what is `settled` substituted into each; a type argument's lower ones
 * `joined` with the literals written open in them as their bases (fillings.ts `withWrittenBases`).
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
      : withWrittenBases(settled, boundsOf, rules);
  return {
    equal: bounds.equal === undefined ? undefined : closed(bounds.equal),
    lower: bounds.lower.map((bound) => ({
      ...closed(bound),
      joined: written === undefined ? undefined : substitute(bound.type, written, rules),
    })),
    upper: bounds.upper.map(closed),
  };
}

/**
 * `bounds` with what the parameters related to it settled to, so one bounded only by another, as a
 * call's parameter type passed where a joined call's is (design.md §4), settles from it: a related
 * parameter below gives a lower bound, one above an upper bound, made by its own call, so one of
 * another call's is what consumes it.
 */
export function withRelatives(
  bounds: VariableBounds,
  { below, above }: Related,
  { settled, callOf }: Pick<BoundsReading, 'callOf'> & { readonly settled: Substitution },
): VariableBounds {
  // One that couldn't be settled hands nothing on: the error type would silence what disagrees.
  const settledOf = (keys: readonly OpenKey[]) =>
    keys.flatMap((key) => {
      const type = settled.get(key);
      return type === undefined || type.kind === 'error'
        ? []
        : [{ type, advice: false, by: callOf(key) }];
    });
  return {
    ...bounds,
    lower: [
      ...bounds.lower,
      ...settledOf(below).map((bound) => ({ ...bound, fresh: false, isShape: false })),
    ],
    upper: [...bounds.upper, ...settledOf(above)],
  };
}
