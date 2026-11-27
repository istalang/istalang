/** Equality and constant patterns compare in the same representation. Checking selects it from
 * the actual producers; after recorded fits run, lowering compares the concrete registers. */
import type { Checker } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { type Fit, testedFit } from '../../types/fitting/fit/index.ts';
import { numericConstruction } from '../../types/fitting/fit/numeric/index.ts';
import { numericEvidence, type TypedProducer } from '../../types/fitting/producer.ts';
import type { Type } from '../../types/type/index.ts';

interface ComparisonPair {
  readonly side: 'left' | 'right';
  readonly producer: TypedProducer;
  readonly target: Type;
}

interface FittedComparison extends ComparisonPair {
  readonly fit: Fit;
}

function directions(left: TypedProducer, right: TypedProducer): readonly ComparisonPair[] {
  return [
    { side: 'right', producer: right, target: left.type },
    { side: 'left', producer: left, target: right.type },
  ];
}

/** Prefer fitting the right into the left, including its ordinary subtype or literal-base fit. */
export function equalityFit(
  checker: Pick<Checker, 'fitValue'>,
  left: TypedProducer,
  right: TypedProducer,
): FittedComparison | undefined {
  for (const pair of directions(left, right)) {
    const fit = testedFit(checker.fitValue(pair.producer, pair.target));
    if (fit !== undefined) {
      return { ...pair, fit };
    }
  }
  return undefined;
}

/** A known numeric construction failure has a source diagnostic even on disjoint static types. */
export function comparisonOf(
  checker: CheckerContext,
  left: TypedProducer,
  right: TypedProducer,
):
  | FittedComparison
  | (ComparisonPair & { readonly problem: 'ambiguous' | 'outOfRange' })
  | undefined {
  const fitted = equalityFit(checker, left, right);
  if (fitted !== undefined) {
    return fitted;
  }
  for (const pair of directions(left, right)) {
    const built = numericConstruction(
      numericEvidence(pair.producer, checker.fitting),
      pair.target,
      checker.fitting,
    );
    if (typeof built === 'string') {
      return { ...pair, problem: built };
    }
  }
  return undefined;
}
