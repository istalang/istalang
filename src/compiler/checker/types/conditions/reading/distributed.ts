/**
 * A condition's alternatives distributed (types/type/conditions/conditions.ts): the record keeps an
 * exact type once, the `or` it meets further whole beside it (`ExactAlternative`), since `exactly`
 * is asked of the subject whole (§8.5). A reader of each alternative's relations, and the
 * constructor joining them, asks them as an `or` of relations alone, which is this view, derived
 * once per condition.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type {
  Condition,
  Conjunction,
  ExactAlternative,
  Relations,
} from '../../type/conditions/conditions.ts';

const distributed = new WeakMap<Condition, readonly Conjunction[]>();

/**
 * `condition`'s alternatives as an `or` of relations alone: an exact type's `rest` distributed
 * over it (`distributedConjunction`), as every reader of each alternative's relations asks.
 */
export function distributedOf(condition: Condition): readonly Conjunction[] {
  return memo(distributed, condition, () => condition.alternatives.flatMap(distributedConjunction));
}

/** `alternative`, or its exact type beside each alternative of its `rest`. */
export function distributedConjunction<Part extends Relations>(
  alternative: Part | ExactAlternative,
): readonly (Part | Conjunction)[] {
  return 'rest' in alternative
    ? besideExact(alternative).map((beside) => ({ ...beside, exactly: alternative.exactly }))
    : [alternative];
}

/** What an exact type's `rest` asks beside it, each alternative relations alone (its invariant). */
export function besideExact({ rest }: ExactAlternative): readonly Conjunction[] {
  return rest.alternatives.flatMap((beside) => ('rest' in beside ? [] : [beside]));
}
