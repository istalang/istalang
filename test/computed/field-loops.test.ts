/**
 * Field loops (docs/proposals/4-computed-types.md §5, spec §11.2): `for key, value in ...x:` runs its
 * body once per field of `x`, in name order, as the body written out once per field. Each pass is
 * checked on its own (each field's overloads), constrained type parameters are checked once per
 * named entry and once for the others, the loop is a loop for `break`, `continue`, labels and
 * `await`, and its key is a single key. A property holds the commute law: a generic loop
 * instantiated, the loop over the concrete struct, and the body written out by hand agree.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { hoverCodeAt } from '../written-types.test-kit.ts';
import { generatedFieldsArbitrary } from './computed.test-kit.ts';

/** Runs `lines` as `main`'s body, giving a String. */
async function runText(
  lines: readonly string[],
  declarations: readonly string[],
): Promise<unknown> {
  return await mainGives('String', lines.join('\n'), ...declarations);
}

describe('a field loop in an editor', () => {
  it("hovers its key and value as every pass's, joined", () => {
    const loop = (cursor: string) => [
      'struct P { b: String, a: Int }',
      'fn f(p: P):',
      '  for k, v in ...p:',
      `    _ = ${cursor}`,
    ];
    expect(hoverCodeAt(...loop('‸k'))).toEqual(['(variable) k: "a" | "b"']);
    expect(hoverCodeAt(...loop('‸v'))).toEqual(['(variable) v: Int | String']);
  });
});

describe('the commute law of a field loop', () => {
  it('agrees: generic and instantiated, over the concrete struct, and written out by hand', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, async (fields) => {
        const declared = fields.map((field) => `${field.name}: ${field.type}`).join(', ');
        const value = `Generated{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`;
        const byHand = fields
          .map((field) => field.name)
          .toSorted()
          .map((name) => `  out = \`\${out}${name}=\${s.${name}};\``);
        const declarations = [
          `struct Generated { ${declared} }`,
          'fn generic<S: { [_]: Stringable }>(s: S) -> String:',
          '  let out = ""',
          '  for k, v in ...s:',
          '    out = `${out}${k}=${v};`',
          '  out',
          'fn concrete(s: Generated) -> String:',
          '  let out = ""',
          '  for k, v in ...s:',
          '    out = `${out}${k}=${v};`',
          '  out',
          'fn written(s: Generated) -> String:',
          '  let out = ""',
          ...byHand,
          '  out',
        ];
        const lines = [`const s = ${value}`, '`${generic(s)}|${concrete(s)}|${written(s)}`'];
        const [generic, concrete, written] = String(await runText(lines, declarations)).split('|');
        expect(generic).toBe(written);
        expect(concrete).toBe(written);
      }),
      { numRuns: 25 },
    );
  });
});
