/**
 * Inference answers as fitting does (proposal 21): with no variable to find, it fits exactly what
 * fitting fits, and a meet over a variable to find takes every value its other part takes, bounding
 * the variable (Rule 6). Every form inference relates by its own reading is held to fitting's, and
 * through it to the algebra's, over the algebra's universe, so a form it misreads shows as a
 * refusal fitting doesn't make. The oracle is fitting, not `isBelow`: fitting refuses some values
 * the algebra puts below on purpose, a function ending in a pack converting none of its parts.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { meetOf } from '../algebra/index.ts';
import { universe } from '../algebra/universe.test-kit.ts';
import { fitOf } from '../fitting/fit/index.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { Inference } from './infer.ts';

const { fitting, rules, types, named } = universe();
const opened = named('T');
const variables = openKeysIn(opened);
const type = fc.constantFrom(
  ...types.filter((each) => !openKeysIn(each).some((key) => variables.includes(key))),
);
const fits = (found: Type, expected: Type) => fitOf(found, expected, fitting) !== undefined;
const shown = (found: Type, expected: Type) => `${typeText(found)} into ${typeText(expected)}`;

describe('inference, against fitting', () => {
  it('fits what fitting fits, and nothing else, with no variable to find', () => {
    fc.assert(
      fc.property(type, type, (found, expected) => {
        const inferred = new Inference([], fitting).match(expected, found);
        expect(inferred, shown(found, expected)).toBe(fits(found, expected));
      }),
      { numRuns: 1000 },
    );
  });

  it('takes into a meet over a variable what its other part takes', () => {
    fc.assert(
      fc.property(type, type, (found, part) => {
        fc.pre(fits(found, part));
        const meet = meetOf(opened, part, rules);
        const inferred = new Inference(variables, fitting).match(meet, found);
        expect(inferred, shown(found, meet)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });
});
