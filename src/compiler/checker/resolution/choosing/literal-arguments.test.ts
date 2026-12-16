/**
 * A literal argument of items with types of their own (§6.3): it has its own type when choosing,
 * and, where that doesn't fit a parameter whose type is known while its items do, it is built as
 * the parameter's type, as a declaration's expected type builds it: `f(struct{c: 3})` for
 * `f(x: { c: Int? })`, `g((3,))` for `g(x: (Int?,))`, `h([3])` for `h(x: Array<Int?>)`, nested
 * too. Here, as a property: it agrees with the literal written where the parameter type is
 * expected. The rule's cases are conformance tests (test/conformance/06-functions/03-overloading/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';

describe('a literal argument of items with types of their own', () => {
  it('agrees with the literal written where the parameter type is expected', {
    timeout: longTestTimeout,
  }, async () => {
    const items = fc.array(fc.integer({ min: -9, max: 9 }), { minLength: 1, maxLength: 4 });
    await fc.assert(
      fc.asyncProperty(items, async (values) => {
        const written = values.join(', ');
        const declarations = [
          'fn total(x: Array<Int?>) -> Int:',
          '  let sum = 0',
          '  for v in x:',
          '    sum += v ?? 0',
          '  sum',
        ];
        expect(await mainGives('String', `\`\${total([${written}])}\``, ...declarations)).toEqual(
          await mainGives(
            'String',
            `const xs: Array<Int?> = [${written}]\n\`\${total(xs)}\``,
            ...declarations,
          ),
        );
      }),
      { numRuns: 15 },
    );
  });
});
