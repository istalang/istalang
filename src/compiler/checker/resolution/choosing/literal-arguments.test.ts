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
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import { decodeJson } from '../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';

/** What `async fn main() -> Future<String>: body` gives after `declarations`. */
async function outcome(declarations: readonly string[], body: string): Promise<unknown> {
  const source = [
    ...declarations,
    "import * as runtime from '/std/runtime'\nlive async fn main() -> String: await runtime.run(runtime.id()) _main()\nista async fn _main() -> String:",
    `  ${body}`,
  ].join('\n');
  const state = await startToEnd(testRuntime(), compiledEncoded(source));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}

describe('a literal argument of items with types of their own', () => {
  it('agrees with the literal written where the parameter type is expected', {
    timeout: slowTestTimeout,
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
        expect(await outcome(declarations, `\`\${total([${written}])}\``)).toEqual(
          await outcome(declarations, `const xs: Array<Int?> = [${written}]\n  \`\${total(xs)}\``),
        );
      }),
      { numRuns: 15 },
    );
  });
});
