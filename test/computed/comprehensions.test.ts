/**
 * Comprehensions over a struct's fields (docs/proposals/4-computed-types.md §5, §6; spec §5.2, §10.5):
 * `[for k, v in ...x: e]` builds an array of one element per field, in name order, the elements
 * agreeing on one type; `struct{id, for k, v in ...x: [k]: e}` builds a struct whose fields are the
 * named ones and each of `x`'s, typed from the expected type or else from each pass, evaluating the
 * named fields as written and then the comprehension in name order. Properties hold the commute
 * law: a generic comprehension instantiated, the one over the concrete struct, and the literal
 * written out by hand agree.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { generatedFieldsArbitrary } from './generated-fields.test-kit.ts';

/** Runs `lines` as `main`'s body, giving a String. */
async function runText(
  lines: readonly string[],
  declarations: readonly string[],
): Promise<unknown> {
  return await mainGives('String', lines.join('\n'), ...declarations);
}

describe('elements holding keys', () => {
  it('agree over any struct, as the array literal written out per field', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, async (fields) => {
        const struct = `struct S { ${fields.map(({ name, type }) => `${name}: ${type}`).join(', ')} }`;
        const literal = `S{${fields.map(({ name, value }) => `${name}: ${value}`).join(', ')}}`;
        const names = fields.map(({ name }) => name).sort();
        const keys = names.map((name) => `const key${name}: "${name}" = "${name}"`);
        const written = `[${names.map((name) => `(key${name}, 1)`).join(', ')}]`;
        const join = '.map(fn pair: `${pair.0}${pair.1}`).join(",")';
        const expected = names.map((name) => `${name}1`).join(',');
        expect(await runText([`[for k, _ in ...${literal}: (k, 1)]${join}`], [struct])).toBe(
          expected,
        );
        expect(await runText([...keys, `${written}${join}`], [struct])).toBe(expected);
      }),
      { numRuns: 20 },
    );
  });
});

describe('the commute law of a struct comprehension', () => {
  it('agrees: generic and instantiated, over the concrete struct, and written out by hand', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, async (fields) => {
        const declared = fields.map((field) => `${field.name}: ${field.type}`).join(', ');
        const value = `Generated{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`;
        const byHand = fields.map((field) => `${field.name}: s.${field.name}`).join(', ');
        const declarations = [
          `struct Generated { ${declared} }`,
          'fn generic<S: {}>(s: S) -> { [F in keyof(S)]: S[F] }:',
          '  struct{for k, v in ...s: [k]: v}',
          'fn concrete(s: Generated) -> Generated:',
          '  Generated{for k, v in ...s: [k]: v}',
          'fn shaped(s: Generated):',
          '  struct{for k, v in ...s: [k]: v}',
          `fn byHand(s: Generated) -> Generated: Generated{${byHand}}`,
          'fn keys<S: { [_]: Stringable }>(s: S) -> String:',
          '  [for k, v in ...s: `${k}=${v}`].join(",")',
        ];
        const lines = [
          `const s = ${value}`,
          'const g = generic(s)',
          '`${g == s}|${concrete(s) == s}|${byHand(s) == s}|${keys(g)}|${keys(shaped(s))}`',
        ];
        const visited = fields
          .toSorted((first, second) => (first.name < second.name ? -1 : 1))
          .map((field) => `${field.name}=${field.value.replaceAll('"', '')}`)
          .join(',');
        expect(await runText(lines, declarations)).toBe(`true|true|true|${visited}|${visited}`);
      }),
      { numRuns: 15 },
    );
  });

  it('evaluates the named fields as written, then the comprehension in name order', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, fc.nat(), async (fields, cut) => {
        const named = fields.slice(0, cut % (fields.length + 1));
        const comprehended = fields.slice(named.length);
        const logged = (field: { readonly name: string }) =>
          `${field.name}: step(&log, "${field.name}")`;
        const source = `struct{${comprehended.map(logged).join(', ')}}`;
        const items = [
          ...named.map(logged),
          `for k, _ in ...${source}: [k]: step(&log, \`comp-\${k}\`)`,
        ];
        const declarations = [
          'fn step(log: &Array<String>, tag: String) -> Int:',
          '  log.push(tag)',
          '  0',
        ];
        const lines = [
          'let log: Array<String> = []',
          `_ = struct{${items.join(', ')}}`,
          'log.join(",")',
        ];
        const expected = [
          ...named.map((field) => field.name),
          ...comprehended.map((field) => field.name),
          ...comprehended.map((field) => `comp-${field.name}`).toSorted(),
        ];
        expect(await runText(lines, declarations)).toBe(expected.join(','));
      }),
      { numRuns: 15 },
    );
  });
});
