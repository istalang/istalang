/**
 * What a `park` stands at and keeps, by key (keep-keys.ts): the same in a debug and a release
 * build, however the module is formatted, and whatever is written above the function.
 */

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Definition } from '../../../../definition/tables/index.ts';
import { formatTextWithin } from '../../../../formatter/format.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkProgram } from '../../../checker/check.ts';
import { mainOf } from '../../../compile.ts';
import { optimize } from '../../../optimizer/index.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { lowerStarts } from '../../lower.ts';

const programs = [
  'test/conformance/06-functions/04-function-types-and-closures/one-function-type.ista',
  'test/conformance/09-marks/02-mark-parameters/unmarked-async-heads.ista',
  'test/conformance/12-errors-and-panics/00-errors-and-panics/propagate-in-closure.ista',
].map((path) => readFileSync(path, 'utf8'));

/** The program `main` roots, lowered as lowering writes it. */
function lowered(main: string): Definition {
  const program = stdProgramOf({ main });
  const entry = mainOf(program, idOf('main'));
  if (entry === undefined) {
    throw new Error('No main.');
  }
  return lowerStarts(checkProgram(program), entry).definition;
}

/**
 * Each entry's parks, by its durable key's digest (a name labels it by offset): each park's site
 * and the keys of what it keeps.
 */
function parksOf(definition: Definition): Record<string, readonly string[]> {
  const parks: Record<string, string[]> = {};
  definition.functions.forEach((entry, index) => {
    if (entry.kind !== 'code') {
      return;
    }
    const key = String(definition.functionKeys[index] ?? index);
    const sites = entry.instructions.flatMap((each) =>
      each.kind === 'park'
        ? [
            `${each.site} keeps ${each.keeps
              .map(({ key: kept }) => kept)
              .toSorted()
              .join(' ')}`,
          ]
        : [],
    );
    if (sites.length > 0) {
      parks[key] = sites;
    }
  });
  return Object.fromEntries(
    Object.entries(parks).map(([name, each]) => [name, each.toSorted()] as const),
  );
}

describe('a park', () => {
  it.each(programs.map((text, at) => [at, text] as const))(
    'keeps the same keys optimized and not (program %i)',
    (_, text) => {
      const definition = lowered(text);
      expect(parksOf(optimize(definition))).toEqual(parksOf(definition));
    },
  );

  it('keeps the same keys however the module is formatted', () => {
    const [text = ''] = programs;
    const plain = parksOf(lowered(text));
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 140 }), (width) => {
        const formatted = formatTextWithin(text, width);
        expect(parksOf(lowered(formatted ?? ''))).toEqual(plain);
      }),
      { numRuns: 3 },
    );
  });

  it('keeps the same keys whatever is written above its function', () => {
    const [text = ''] = programs;
    const above = text.replace(
      '\nstruct Order',
      '\n# A function, and comments, written above.\nfn unrelated(x: Int) -> Int: x + 1\n\nstruct Order',
    );
    expect(above).not.toBe(text);
    expect(parksOf(lowered(above))).toEqual(parksOf(lowered(text)));
  });
});
