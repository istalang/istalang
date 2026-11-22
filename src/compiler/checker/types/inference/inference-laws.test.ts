/**
 * Inference answers as fitting and the algebra do (proposal 21), over the algebra's universe, so a
 * form inference misreads shows as a disagreement:
 *
 * - With no variable to find, it fits exactly what fitting fits.
 * - A meet over a variable to find takes every value the algebra puts below its other part
 *   (Rule 6), and what it takes fits the meet once the variable is its bound: no conversion making
 *   another value is taken for one part.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { meetOf } from '../algebra/index.ts';
import { isBelow, isEmpty } from '../algebra/questions.ts';
import { universe } from '../algebra/universe.test-kit.ts';
import { fitOf } from '../fitting/fit/index.ts';
import { substitute } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { typeText } from '../text/type-text.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { Inference } from './infer.ts';

const { fitting, rules, types, named } = universe();
const opened = named('T');
const [variable] = openKeysIn(opened) as [OpenKey];
const type = fc.constantFrom(...types.filter((each) => !openKeysIn(each).includes(variable)));
const fits = (found: Type, expected: Type) => fitOf(found, expected, fitting) !== undefined;
const shown = (found: Type, expected: Type) => `${typeText(found)} into ${typeText(expected)}`;
const isOneElementTuple = (each: Type) => each.kind === 'tuple' && each.elements.length === 1;

describe('inference, against fitting and the algebra', () => {
  it('fits what fitting fits, and nothing else, with no variable to find', () => {
    fc.assert(
      fc.property(type, type, (found, expected) => {
        const inferred = new Inference([], fitting).match(expected, found);
        expect(inferred, shown(found, expected)).toBe(fits(found, expected));
      }),
      { numRuns: 1000 },
    );
  });

  it("takes into a meet over a variable what is below the meet's other part", () => {
    fc.assert(
      fc.property(type, type, (found, part) => {
        fc.pre(isEmpty(found, rules).kind === 'no' && isBelow(found, part, rules).kind === 'yes');
        const meet = meetOf(opened, part, rules);
        expect(new Inference([variable], fitting).match(meet, found), shown(found, meet)).toBe(
          true,
        );
      }),
      { numRuns: 1000 },
    );
  });

  it('takes into a meet over a variable only what fits it once the variable is its bound', () => {
    fc.assert(
      fc.property(type, type, (found, part) => {
        fc.pre(isEmpty(found, rules).kind === 'no');
        const meet = meetOf(opened, part, rules);
        // TODO(B168): fitting takes a one-element tuple's element out after testing the tuple
        // against what a difference takes out, so `(0,)` goes into `Int - 0` as `0`.
        fc.pre(!(isOneElementTuple(found) && meet.kind === 'difference'));
        const inference = new Inference([variable], fitting);
        fc.pre(inference.match(meet, found));
        const bound = inference.boundOf(variable);
        fc.pre(bound !== undefined);
        const settled = substitute(meet, new Map([[variable, bound]]), rules);
        expect(fits(found, settled), `${shown(found, meet)} at ${typeText(bound)}`).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });
});
