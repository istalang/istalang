/** Each lower bound identifies one numeric producer across candidate copies. Reading its
 * candidate-specific destination reveals whether its base is kept, even inside a fresh aggregate.
 * Only a fully known group can report an overload tie before the enclosing scope settles. */

import { matchConversion } from '../../../types/fitting/fit/index.ts';
import { numericEvidence } from '../../../types/fitting/producer.ts';
import { constructionVariable } from '../../../types/inference/settling/aggregate-agreement.ts';
import {
  expectationOf,
  type SystemReading,
  tentativeIn,
} from '../../../types/inference/system-reading.ts';
import type { LowerBound } from '../../../types/inference/variable-bounds.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import type { OpenKey, Type } from '../../../types/type/index.ts';

interface NumericLeaves {
  readonly known: boolean;
  readonly converted: readonly LowerBound[];
}

const noNumericLeaves: NumericLeaves = { known: false, converted: [] };

/** Numeric constructions this candidate requires among the open parts of an argument. */
export function numericLeaves(type: Type, reading: SystemReading): NumericLeaves {
  const parts = openKeysIn(type);
  if (parts.length === 0) {
    return noNumericLeaves;
  }
  const converted: LowerBound[] = [];
  let hasNumber = false;
  let known = true;
  for (const key of constructionParts(parts, reading)) {
    const { lower } = reading.boundsOf(key);
    if (constructionVariable(key) !== undefined && lower.length > 0) {
      const numeric = lower.filter(
        (bound) => numericEvidence(bound, reading.fitting) !== undefined,
      );
      if (numeric.length > 0) {
        hasNumber = true;
        converted.push(...conversionsFor(key, numeric, reading));
      }
    } else {
      known = false;
    }
  }
  return { known: known && hasNumber, converted };
}

function conversionsFor(
  key: OpenKey,
  numeric: readonly LowerBound[],
  reading: SystemReading,
): readonly LowerBound[] {
  const expected = expectationOf(key, reading, 'none');
  const target = expected === undefined ? undefined : tentativeIn(expected, reading);
  return target === undefined
    ? []
    : numeric.filter(
        (bound) => matchConversion(bound, target, reading.fitting)?.conversion.kind === 'numeric',
      );
}

/** Only construction variables give access to producers; a stored value contributes its own type. */
function* constructionParts(parts: readonly OpenKey[], reading: SystemReading): Generator<OpenKey> {
  const pending = [...parts];
  const seen = new Set<OpenKey>();
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    if (!seen.has(key) && reading.isVariable(key)) {
      seen.add(key);
      yield key;
      if (constructionVariable(key) !== undefined) {
        for (const bound of reading.boundsOf(key).lower) {
          pending.push(...openKeysIn(bound.type));
        }
      }
    }
  }
}
