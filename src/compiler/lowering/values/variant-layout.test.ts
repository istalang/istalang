/**
 * A variant lays its fields out in name order, as a struct does (§5.2 "Field order"): the
 * Definition's entry for an enum lists each variant's fields so, while its constructor and a
 * positional pattern take them as declared. Fields are drawn in shuffled declaration order, so a
 * layout following the declaration, or a value built in it, shows as swapped values or a
 * differently ordered entry.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { definitionOf, programGives, programRunning } from '../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';

/** camelCase names whose UTF-16 order differs from any other: `aB` before `aa`, `z10` before `z9`. */
const names = ['b', 'a', 'aB', 'z9', 'z10', 'aa', 'ab', 'c'] as const;

const declaredNames = fc.shuffledSubarray([...names], { minLength: 2 });

describe('variant layout', () => {
  it('lists fields in name order, built and matched as declared', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(declaredNames, async (declared) => {
        const fields = declared.map((name) => `${name}: Int`).join(', ');
        const given = declared.map((_, index) => String(10 * (index + 1))).join(', ');
        const bound = declared.join(', ');
        const body = [
          `const v: E = E.V(${given})`,
          'match v:',
          `  case V(${bound}): [${bound}]`,
          '  case W: []',
        ].join('\n');
        const main = programRunning('Array<Int>', body, `enum E { V(${fields}), W }`);
        const entry = definitionOf(main).types.find((type) => type.name === '/pkg/main.E');
        const variant = entry?.kind === 'enum' ? entry.variants[0] : undefined;
        expect(variant?.fields.map((field) => field.name)).toEqual(
          declared.toSorted(compareOrdered),
        );
        expect(await programGives(main)).toEqual(declared.map((_, index) => 10 * (index + 1)));
      }),
      { numRuns: 30 },
    );
  });
});
