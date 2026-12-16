/**
 * Iterating (§8.4), as properties over generated ranges, strings and arrays of optionals: `for`
 * runs the cursor `iterate` gives, item by item. Its rules case by case are the conformance
 * tree's (08-generics-and-traits/04-built-in-traits/iterating.test.ista).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';

const ends = fc.integer({ min: -5, max: 5 });

/** Printable ASCII a string literal holds as it is. */
const plain = /^[ !#-[\]-~]$/u;

/** `text` as a string literal, each code point but plain ASCII escaped as `\u{…}`. */
function literalOf(text: string): string {
  const points = [...text].map((point) =>
    plain.test(point) ? point : `\\u{${point.codePointAt(0)?.toString(16)}}`,
  );
  return `"${points.join('')}"`;
}

describe('a cursor', () => {
  it('gives the ints from a range start below its end, and nothing from any other', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(ends, ends, async (start, end) => {
        const ints = Array.from(
          { length: Math.max(0, end - start) },
          (_, offset) => start + offset,
        );
        expect(await mainGives('Array<Int>', `[for i in ${start}..${end}: i]`)).toEqual(ints);
      }),
      { numRuns: 10 },
    );
  });

  it("gives a string's code points, astral ones whole", {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: 'binary', maxLength: 6 }), async (text) => {
        expect(await mainGives('Array<String>', `[for c in ${literalOf(text)}: c]`)).toEqual([
          ...text,
        ]);
      }),
      { numRuns: 10 },
    );
  });

  it('gives every item of an array of optionals, a stored none never ending it', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.option(ends, { nil: null }), { maxLength: 4 }),
        async (items) => {
          const literal = items.map((item) => item ?? 'none').join(', ');
          const body = `const xs: Array<Int?> = [${literal}]\n[for x in xs: x]`;
          expect(await mainGives('Array<Int?>', body)).toEqual(items);
        },
      ),
      { numRuns: 10 },
    );
  });
});
