/**
 * Inference answers as fitting and the algebra do (proposal 21), over the algebra's universe, so a
 * form inference misreads shows as a disagreement:
 *
 * - With no variable to find, it fits exactly what fitting fits.
 * - A meet or a difference over a variable bounds it as the variable alone would, in each hole
 *   (§4.2): a value given for it, one taken exactly, and a function's parameter or result.
 * - Where another argument gives the variable, a value goes into a meet over it as it fits the
 *   meet at that type, and fits it at the type the variable is found to be.
 * - A value of a meet over a type decided now goes where its other part goes, in each hole, and
 *   fits there at the variable's bound (Rule 6), as does a difference of it.
 *
 * Each law runs over every pair, not a sample: its counterexamples are few among thousands.
 */

import { describe, expect, it } from 'vitest';
import { differenceOf, isTestable, meetOf } from '../algebra/index.ts';
import { isEmpty } from '../algebra/questions.ts';
import { universe } from '../algebra/universe.test-kit.ts';
import { fitOf } from '../fitting/fit/index.ts';
import { substitute } from '../parts/substitution.ts';
import { mentions, openKeysIn } from '../parts/type-parts.ts';
import { typeText } from '../text/type-text.ts';
import { functionType } from '../type/functions/function-types.ts';
import { plainValue } from '../type/functions/passing.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { noneType } from '../type/primitives.ts';
import { tupleType } from '../type/tuples.ts';
import { Inference } from './infer.ts';

const { fitting, rules, types, named } = universe();
const opened = named('T');
const [variable] = openKeysIn(opened) as [OpenKey];
const others = types.filter((each) => !mentions(each, variable));
const inhabited = others.filter((each) => isEmpty(each, rules).kind === 'no');
const fits = (found: Type, expected: Type) => fitOf(found, expected, fitting) !== undefined;
const at = (type: Type, given: Type) => substitute(type, new Map([[variable, given]]), rules);
const shown = (found: Type, expected: Type) => `${typeText(found)} into ${typeText(expected)}`;
/** The meets and the differences over the variable the universe makes, each kept as written. */
const overVariable = [
  ...others.map((part) => meetOf(opened, part, rules)),
  ...others.filter(isTestable).map((taken) => differenceOf(opened, taken, rules)),
].filter((form) => form.kind === 'meet' || form.kind === 'difference');

/**
 * The places a type stands in that relate it by a rule of their own, each a hole: at the top, a
 * function's parameter, which relates it the other way round, and in an invariant argument, which
 * asks equality, a tuple's item, and a function's parameter and result.
 */
const holes: Readonly<Record<string, (type: Type) => Type>> = (() => {
  const cell = named('Cell<Int>');
  const fn = named('fn(Int) -> Int');
  if (cell.kind !== 'nominal' || fn.kind !== 'function') {
    throw new Error('The universe has no Cell<Int> or fn(Int) -> Int.');
  }
  const inCell = (type: Type): Type => ({ ...cell, arguments: [type] });
  return {
    top: (type) => type,
    'Cell<·>': inCell,
    'Cell<(·,)>': (type) => inCell(tupleType([type])),
    'fn(·) -> Int': (type) => functionType({ ...fn, parameters: [{ type, passing: plainValue }] }),
    'Cell<fn(·) -> Int>': (type) =>
      inCell(functionType({ ...fn, parameters: [{ type, passing: plainValue }] })),
    'Cell<fn(Int) -> ·>': (type) => inCell(functionType({ ...fn, result: type })),
  };
})();

describe('exact inference probes', () => {
  it('releases earlier tuple-slot bindings before trying another candidate', () => {
    const inference = new Inference([variable], fitting);
    const declared = tupleType([opened, named('Bool')]);
    const evidence = inference.withTentativeEquality(
      declared,
      tupleType([named('Int'), named('String')]),
      () => inference.boundOf(variable),
    );
    expect(evidence).toEqual(named('Int'));
    expect(inference.boundOf(variable)).toBeUndefined();
    expect(inference.matchExactly(declared, tupleType([named('Int'), named('String')]))).toBe(
      false,
    );
    expect(inference.boundOf(variable)).toBeUndefined();
    expect(inference.matchExactly(declared, tupleType([named('String'), named('Bool')]))).toBe(
      true,
    );
    expect(typeText(inference.boundOf(variable) as Type)).toBe('String');
  });
});

/** The pairs of `founds` and `parts` that `breaks`, shown. */
function brokenBy<Part>(
  founds: readonly Type[],
  parts: readonly Part[],
  breaks: (found: Type, part: Part) => string | undefined,
): readonly string[] {
  return founds.flatMap((found) =>
    parts.flatMap((part) => {
      const broken = breaks(found, part);
      return broken === undefined ? [] : [broken];
    }),
  );
}

/**
 * Why a value of `found` doesn't go into `meet` where another argument gives the variable `given`,
 * though it fits the meet at that type; undefined where it does, or doesn't fit there.
 */
function refusedAt(found: Type, meet: Type, given: Type): string | undefined {
  const inference = new Inference([variable], fitting);
  if (!(inference.match(opened, given) && fits(found, at(meet, given)))) {
    return undefined;
  }
  const bound = inference.boundOf(variable);
  const taken = inference.match(meet, found) && bound !== undefined && fits(found, at(meet, bound));
  return taken ? undefined : `${shown(found, meet)} at ${typeText(given)}`;
}

describe('inference, against fitting and the algebra', () => {
  it('fits what fitting fits, and nothing else, with no variable to find', () => {
    const broken = brokenBy(others, others, (found, expected) =>
      new Inference([], fitting).match(expected, found) === fits(found, expected)
        ? undefined
        : shown(found, expected),
    );
    expect(broken).toEqual([]);
  });

  // One test per hole: each ranges over every pair, so together they would pass a test's limit.
  it.each(Object.entries(holes))(
    'bounds a variable through a meet or a difference over it as itself, in %s',
    (_hole, hole) => {
      const boundBy = (expected: Type, found: Type) => {
        const inference = new Inference([variable], fitting);
        inference.match(expected, found);
        const bound = inference.boundOf(variable);
        return bound === undefined ? 'nothing' : typeText(bound);
      };
      const broken = brokenBy(inhabited, overVariable, (found, form) =>
        boundBy(hole(form), hole(found)) === boundBy(hole(opened), hole(found))
          ? undefined
          : shown(found, form),
      );
      expect(broken).toEqual([]);
    },
  );

  // Choosing among overloads counts such a value for no candidate (resolution/choosing/choice.ts),
  // so each relation answering not yet is noted, an invariant one, which asks equality, too. One
  // test per hole, as each ranges over every pair.
  it.each(Object.entries(holes))(
    'notes a value it takes into a meet or a difference over a variable as waiting, in %s',
    (_hole, hole) => {
      const broken = brokenBy(inhabited, overVariable, (found, form) => {
        const inference = new Inference([variable], fitting);
        return inference.match(hole(form), hole(found)) && inference.waits === 0
          ? shown(found, form)
          : undefined;
      });
      expect(broken).toEqual([]);
    },
  );

  it('takes into a meet a value it fits at the type another argument gives the variable', () => {
    const broken = brokenBy(inhabited, others, (found, part) => {
      const meet = meetOf(opened, part, rules);
      return refusedAt(found, meet, found) ?? refusedAt(found, meet, part);
    });
    expect(broken).toEqual([]);
  });

  // Rule 6 on the value's side: a value of `T & A`, `T` decided now (the enclosing body's), is a
  // value of `A`, and one of a difference of it a value of its left side. Here `U` is found.
  it('takes a value of a meet over a type decided now where it takes its other part', () => {
    const sought = named('U');
    const [finding] = openKeysIn(sought) as [OpenKey];
    const parts = inhabited.filter((each) => !mentions(each, finding));
    const broken = brokenBy(parts, Object.values(holes), (part, hole) => {
      const expected = hole(sought);
      if (!new Inference([finding], fitting).match(expected, hole(part))) {
        return;
      }
      const meet = meetOf(opened, hole(part), rules);
      const values = meet.kind === 'meet' ? [meet, differenceOf(meet, noneType, rules)] : [];
      const refused = values.find((value) => {
        const inference = new Inference([finding], fitting);
        if (!inference.match(expected, value)) {
          return true;
        }
        const bound = inference.boundOf(finding);
        const settled =
          bound === undefined
            ? undefined
            : substitute(expected, new Map([[finding, bound]]), rules);
        return settled !== undefined && !fits(value, settled);
      });
      return refused === undefined ? undefined : shown(refused, expected);
    });
    expect(broken).toEqual([]);
  });
});
