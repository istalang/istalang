/**
 * Docstrings (§2.3): the doc a declaration's tree holds, from first in its indented body or a
 * module, or from the line below a declaration without one. Where triple quotes are refused or read
 * as a raw string is a conformance test (test/conformance/02-lexical-structure/03-docstrings/).
 */

import { describe, expect, it } from 'vitest';
import type { Module } from '../../../syntax/declarations/index.ts';
import { lines, parseAs, reported } from '../../parse.test-kit.ts';

const q3 = '"""';
const sentence = /\.$/u;

/**
 * The docstrings of a module and of its items, by the item's kind; undefined if it reported
 * anything.
 */
function docsOf(text: string): readonly (readonly [string, string | undefined])[] | undefined {
  if (reported('module', text).codes.length > 0) {
    return undefined;
  }
  const module = parseAs('module', text).node as Module;
  return [
    ['Module', module.doc?.value],
    ...module.items.map(
      (item) => [item.kind, 'doc' in item ? item.doc?.value : undefined] as const,
    ),
  ];
}

describe('where a docstring stands', () => {
  it('documents a module from its first line', () => {
    expect(docsOf(lines('# license', `${q3}Purchases.${q3}`, 'const x = 1'))).toEqual([
      ['Module', 'Purchases.'],
      ['VariableDeclaration', undefined],
    ]);
  });

  it.each([
    ['a function', lines('fn f():', `    ${q3}Does f.${q3}`, '    1'), 'FunctionDeclaration'],
    ['a struct', lines('struct P:', `    ${q3}A point.${q3}`, '    x: Int'), 'StructDeclaration'],
    ['an enum', lines('enum C:', `    ${q3}A color.${q3}`, '    Red'), 'EnumDeclaration'],
    [
      'a trait',
      lines('trait T:', `    ${q3}Has f.${q3}`, '    fn f(self: Self) -> Int'),
      'TraitDeclaration',
    ],
  ])('documents %s from the first line of its body', (_, text, kind) => {
    expect(docsOf(text)?.[1]).toEqual([kind, expect.any(String)]);
  });

  it.each([
    ['an extern function', lines('extern fn now() -> Int', `    ${q3}The time.${q3}`)],
    ['an extern struct', lines('extern struct D', `    ${q3}A decimal.${q3}`)],
    ['a struct in braces', lines('struct P { x: Int }', `    ${q3}A point.${q3}`)],
  ])('documents %s from the line below it', (_, text) => {
    expect(docsOf(text)?.[1]?.[1]).toMatch(sentence);
  });

  it("documents a trait's requirement from the line below it", () => {
    const text = lines('trait T:', '    fn f(self: Self) -> Int', `        ${q3}Gives f.${q3}`);
    const [trait] = (parseAs('module', text).node as Module).items;
    expect(trait?.kind === 'TraitDeclaration' && trait.members[0]).toMatchObject({
      doc: { value: 'Gives f.' },
    });
  });

  it('documents nothing without a docstring, leaving the field out', () => {
    const [item] = (parseAs('module', 'fn f():\n    1').node as Module).items;
    expect(item?.kind).toBe('FunctionDeclaration');
    expect(item !== undefined && 'doc' in item).toBe(false);
  });
});

it.each(['; const surprise = 1', ' @Tag'])(
  'does not consume a non-standalone raw string below a declaration (%s)',
  (tail) => {
    const text = lines('struct X {}', `  ${q3}text${q3}${tail}`);
    const [item] = (parseAs('module', text).node as Module).items;
    expect(item?.kind === 'StructDeclaration' && item.doc).toBeUndefined();
  },
);
