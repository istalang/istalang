/**
 * Inference answers as fitting and the algebra do (proposal 21), over the algebra's universe, so a
 * form inference misreads shows as a disagreement:
 *
 * - With no variable to find, it fits exactly what fitting fits.
 * - A meet over a variable to find takes every value it fits as the variable written (§8.1), as
 *   the value itself or as the meet's other part, and what it takes fits the meet once the variable
 *   is its bound (Rule 6): one value, converted whole, is a value of every part.
 *
 * Each law runs over every pair, not a sample: its counterexamples are few among thousands.
 */

import { describe, expect, it } from 'vitest';
import { meetOf } from '../algebra/index.ts';
import { isEmpty } from '../algebra/questions.ts';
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
const others = types.filter((each) => !openKeysIn(each).includes(variable));
const inhabited = others.filter((each) => isEmpty(each, rules).kind === 'no');
const fits = (found: Type, expected: Type) => fitOf(found, expected, fitting) !== undefined;
const shown = (found: Type, expected: Type) => `${typeText(found)} into ${typeText(expected)}`;

/** The pairs of `founds` and `parts` that `breaks`, shown. */
function brokenBy(
  founds: readonly Type[],
  breaks: (found: Type, part: Type) => string | undefined,
): readonly string[] {
  return founds.flatMap((found) =>
    others.flatMap((part) => {
      const broken = breaks(found, part);
      return broken === undefined ? [] : [broken];
    }),
  );
}

describe('inference, against fitting and the algebra', () => {
  it('fits what fitting fits, and nothing else, with no variable to find', () => {
    const broken = brokenBy(others, (found, expected) =>
      new Inference([], fitting).match(expected, found) === fits(found, expected)
        ? undefined
        : shown(found, expected),
    );
    expect(broken).toEqual([]);
  });

  it('takes into a meet over a variable what fits it as the variable written', () => {
    const broken = brokenBy(inhabited, (found, part) => {
      const meet = meetOf(opened, part, rules);
      const written = [found, part].some((each) =>
        fits(found, substitute(meet, new Map([[variable, each]]), rules)),
      );
      return !written || new Inference([variable], fitting).match(meet, found)
        ? undefined
        : shown(found, meet);
    });
    expect(broken).toEqual([]);
  });

  it('takes into a meet over a variable only what fits it once the variable is its bound', () => {
    const broken = brokenBy(inhabited, (found, part) => {
      const meet = meetOf(opened, part, rules);
      const inference = new Inference([variable], fitting);
      const bound = inference.match(meet, found) ? inference.boundOf(variable) : undefined;
      return bound === undefined ||
        fits(found, substitute(meet, new Map([[variable, bound]]), rules))
        ? undefined
        : `${shown(found, meet)} at ${typeText(bound)}`;
    });
    expect(broken).toEqual([]);
  });
});
