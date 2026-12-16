/**
 * Rest in struct patterns (docs/proposals/4-computed-types.md §7; spec §11.3, §4.5): `...rest`,
 * last in a struct pattern, binds a copy of the fields no other item names, as the shape of those
 * fields, or, over a type parameter with a struct constraint, an opaque struct field loops,
 * comprehensions and keys reach. It can't fail, so declaration targets take it as `match` and
 * `is` do. Properties hold the commute law: a generic split instantiated, the split over the
 * concrete struct, and the fields written out by hand agree.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatText } from '../../src/formatter/format.ts';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { type GeneratedField, generatedFieldsArbitrary } from './generated-fields.test-kit.ts';

/** Runs `lines` as `main`'s body, giving a String. */
async function runText(
  lines: readonly string[],
  declarations: readonly string[],
): Promise<unknown> {
  return await mainGives('String', lines.join('\n'), ...declarations);
}

describe('where a rest stands', () => {
  it('formats as written, last in its braces', () => {
    const source = [
      'fn f(p: { a: Int, b: Int }) -> Int:',
      '  const struct{a,   ...rest} = p',
      '  match p:',
      '    case struct{b == 1, ..._}: a',
      '    case _: rest.b',
      '',
    ].join('\n');
    const formatted = formatText(source) ?? '';
    expect(formatted).toContain('const struct{a, ...rest} = p');
    expect(formatText(formatted)).toBe(formatted);
  });
});

/** The type each generated field is spelled with in a struct declaration. */
function declared(fields: readonly GeneratedField[]): string {
  return fields.map((field) => `${field.name}: ${field.type}`).join(', ');
}

/** The fields in name order, as every struct visits them (§5.2). */
function inNameOrder(fields: readonly GeneratedField[]): readonly GeneratedField[] {
  return [...fields].sort((first, second) => (first.name < second.name ? -1 : 1));
}

/** What a split prints: the named field, then each field of the rest as `name=value`. */
function splitText(named: GeneratedField, rest: readonly GeneratedField[]): string {
  const literal = (field: GeneratedField) => field.value.replaceAll('"', '');
  return [
    literal(named),
    ...inNameOrder(rest).map((field) => `${field.name}=${literal(field)}`),
  ].join('|');
}

describe('the commute law for rests', () => {
  it('agrees generic, over the concrete struct and written by hand, empty rests included', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(generatedFieldsArbitrary, async (fields) => {
        const [named, ...rest] = fields;
        if (named === undefined) {
          return;
        }
        const body = (parameter: string) => [
          `  const struct{${named.name}, ...rest} = ${parameter}`,
          `  let out = \`\${${named.name}}\``,
          '  for k, v in ...rest:',
          '    out = `${out}|${k}=${v}`',
          '  out',
        ];
        const declarations = [
          `struct Generated { ${declared(fields)} }`,
          `fn generic<S: { ${named.name}: ${named.type}, [_]: Stringable }>(s: S) -> String:`,
          ...body('s'),
          'fn concrete(g: Generated) -> String:',
          ...body('g'),
          'fn rebuilt(g: Generated) -> Bool:',
          `  const struct{${named.name}, ...rest} = g`,
          `  rest == struct{${rest.map((field) => `${field.name}: g.${field.name}`).join(', ')}}`,
        ];
        const value = `Generated{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`;
        const lines = [`const g = ${value}`, '`${generic(g)}#${concrete(g)}#${rebuilt(g)}`'];
        const expected = splitText(named, rest);
        expect(await runText(lines, declarations)).toBe(`${expected}#${expected}#true`);
      }),
      { numRuns: 25 },
    );
  });
});
