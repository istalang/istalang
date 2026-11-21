/**
 * What a take surely matches lies within what its row covers (takes.ts): no value a later case's
 * binder no longer holds reaches that case for exhaustiveness, over the algebra's universe. Of a
 * part of finitely many constructors: an open part's values are keyed by the type or the literal
 * a case names, so a literal and its base are told apart there (B165).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { constructorsOf } from '../../../types/algebra/constructors-of.ts';
import { isTestable, sampleOf } from '../../../types/algebra/index.ts';
import { universe } from '../../../types/algebra/universe.test-kit.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { analyzedCases } from '../exhaustiveness/outside-values.ts';
import { rowOf, surelyOf, type Take, typedTake } from './takes.ts';

const { checker, rules, types } = universe();
const own = fc.constantFrom(...types.filter((each) => constructorsOf(each, rules).kind !== 'open'));
const testable = fc.constantFrom(...types.filter(isTestable));
const take = fc.oneof(
  testable.map(typedTake),
  fc
    .array(testable, { minLength: 2, maxLength: 3 })
    .map((each): Take => ({ kind: 'alternatives', takes: each.map(typedTake) })),
);

describe('a take', () => {
  it('surely matches only values its row covers', () => {
    fc.assert(
      fc.property(own, take, (part, taking) => {
        const row = rowOf(rules, part, taking);
        const sample = sampleOf(surelyOf(rules, taking, { own: part, left: part }), rules);
        const probe = sample === undefined ? undefined : rowOf(rules, part, typedTake(sample));
        if (row === undefined || probe === undefined) {
          return;
        }
        const cases = [row, probe].map((shape) => ({ shape, guarded: false }));
        const { unreachable } = analyzedCases(checker, part, cases);
        expect(unreachable, shownTake(part, taking, sample)).toContain(1);
      }),
      { numRuns: 600 },
    );
  });
});

/** A failing law's part, take and sample, as text. */
function shownTake(part: Type, taking: Take, sample: Type | undefined): string {
  const taken = taking.kind === 'typed' ? [taking.type] : [];
  return [part, ...taken, ...(sample === undefined ? [] : [sample])].map(typeText).join(' ; ');
}
