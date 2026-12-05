/**
 * The relations over closed types, against the algebra (tracker Q193): with no variable and every
 * part known, `exactly` is one normal form, so the part-by-part walk adds nothing but binding; and
 * `within` is never wider than the algebra's order, narrower only where equivalent types are laid
 * out apart or the subject is empty, as ../../types/conditions/implication.ts `isWithin` says.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Asking } from '../../contexts/goals.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { universe } from '../../types/algebra/universe.test-kit.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { isKnown } from '../../types/parts/knowing.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Matching } from './matching.ts';
import { relatesExactly } from './relations.ts';

const { checker, rules, types } = universe();
const known = fc.constantFrom(...types.filter(isKnown));

/** A question binding no variable; relating reads only its checker's type rules. */
function closedMatching(): Matching {
  return {
    asking: { checker } as unknown as Asking,
    variables: new Set(),
    bound: new Map(),
    unfolding: new UnfoldingPairs(),
  };
}

describe('over closed types', () => {
  it('relates exactly what is one normal form', () => {
    fc.assert(
      fc.property(known, known, (pattern, subject) => {
        const related = relatesExactly(closedMatching(), pattern, subject).kind === 'yes';
        expect(related, `${typeText(pattern)} ; ${typeText(subject)}`).toBe(
          sameNormalForm(pattern, subject),
        );
      }),
    );
  });

  it('holds within only what the algebra orders below', () => {
    fc.assert(
      fc.property(known, known, (type, within) => {
        fc.pre(isWithin(type, within, rules));
        expect(isBelow(type, within, rules).kind, `${typeText(type)} ; ${typeText(within)}`).toBe(
          'yes',
        );
      }),
    );
  });
});
