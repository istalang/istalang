/**
 * Docstrings (§2.3): first in a declaration's indented body or a module, or on the line below a
 * declaration without one; refused anywhere else.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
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
    expect(reported('module', text)).toEqual(reportedNothing);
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

describe('triple quotes in expression position', () => {
  it.each([
    ['a later statement', lines('fn f():', '    1', `    ${q3}Late.${q3}`)],
    ['a branch', lines('fn f():', '    if x:', `        ${q3}Raw.${q3}`, '        1')],
    ['a constant', `const x = ${q3}Raw.${q3}`],
    ['a receiver on the first line', lines('fn f():', `    ${q3}Raw.${q3}.length()`)],
  ])('parses %s', (_, text) => {
    expect(reported('module', text)).toEqual(reportedNothing);
  });
});

describe('triple quotes in a declaration list', () => {
  it.each([
    ['after an import', lines("import * as t from '/std/time'", `${q3}Late.${q3}`)],
    ['below a variable', lines('const x = 1', `    ${q3}No.${q3}`)],
  ])('is reported %s', (_, text) => {
    const quoted = text.replaceAll(q3, '"');
    const { codes } = reported('module', text);
    expect(codes).toContain(2013);
    expect(codes).toEqual(reported('module', quoted).codes);
  });
});

it('reads raw strings in a type-match arm', () => {
  expect(reported('module', 'type F<T> = match T:\n  case _: """x"""')).toEqual(reportedNothing);
});

it('reads raw quoted keys in indented maps', () => {
  expect(reported('module', 'const names: Map<String,Int> =\n  """a""": 1')).toEqual(
    reportedNothing,
  );
});

it.each(['; const surprise = 1', ' @Tag'])(
  'does not consume a non-standalone raw string below a declaration (%s)',
  (tail) => {
    const text = lines('struct X {}', `  ${q3}text${q3}${tail}`);
    expect(reported('module', text).codes.length).toBeGreaterThan(0);
    const [item] = (parseAs('module', text).node as Module).items;
    expect(item?.kind === 'StructDeclaration' && item.doc).toBeUndefined();
  },
);
