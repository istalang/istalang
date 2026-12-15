/**
 * Type operators (§4.2, §5.2, §8.3): meets and differences print as written, `any` and `keyof`
 * call-like, a bare `any` as the grouping it is handed tells, in parentheses where its split binds
 * looser than what surrounds it, and as written where none was handed.
 */

import { describe, expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { nodesUnder } from '../compiler/syntax/tree/traversal.ts';
import type { AnyType } from '../compiler/syntax/types/any-types.ts';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText, formatTree } from './format.ts';

describe('meets, differences and call-like forms', () => {
  it('print as written', () => {
    const text = lines(
      'type A = X & Y - Int | Z',
      'type B = (X - Y) - Z',
      'type C = X - (Y - Z)',
      'type D = (any(X & Y) & T)?',
      'type E = keyof((A, B)) - "a"',
      'type F = Int - -1',
      'fn f<T: (A & (B & C))>(x: T): x',
      'fn g(x: any((A & (B | C)))): x',
      'fn h(x: X) -> Bool:',
      '  match x:',
      '    case any(A & B) as v: v is any(C)',
      '    case any: false',
    );
    expect(formatText(text)).toBe(text);
    const { actual, expected } = roundTripOf(text);
    expect(actual).toEqual(expected);
  });
});

describe('typeof (§5.2)', () => {
  it('breaks a long path inside its parentheses, as every call-like type does', () => {
    const path =
      'veryLongNameOne.veryLongNameTwo.veryLongNameThree.veryLongNameFour.veryLongNameFive';
    const text = lines('const c: typeof(', `  ${path}.six`, ') = 1');
    expect(formatText(text)).toBe(text);
    expect(formatText(`const c: typeof(${path}.six) = 1`)).toBe(text);
  });
});

describe('the bare forms', () => {
  it.each([
    ['type A = keyof S', 'type A = keyof(S)'],
    ['type A = keyof S[K] | T', 'type A = keyof(S[K]) | T'],
    ['type A = any X', 'type A = any(X)'],
    ['type A = any X?', 'type A = any(X)?'],
    ['type A = any X & Y', 'type A = any X & Y'],
  ])('print %j, with no grouping handed, as %j', (written, printed) => {
    expect(formatText(`${written}\n`)).toBe(`${printed}\n`);
  });

  /** `text` formatted with each bare `any` taking `taken` of its names. */
  function formattedTaking(text: string, taken: number): string | undefined {
    const tree = parseText(text);
    const bare = nodesUnder(tree, tree.root).filter(
      (node): node is AnyType => node.kind === 'AnyType' && node.form === 'bare',
    );
    return formatTree(tree, { anyGroupings: new Map(bare.map((node) => [node, taken])) });
  }

  it.each([
    ['type A = any X & Y & T', 3, 'type A = any(X & Y & T)'],
    ['type A = any X & Y & T', 2, 'type A = any(X & Y) & T'],
    ['type A = any X & T?', 1, 'type A = (any(X) & T)?'],
    ['type A = any X & T - Int', 1, 'type A = (any(X) & T) - Int'],
    ['type A = Int - any X & T', 1, 'type A = Int - (any(X) & T)'],
    ['type A = any X & T[K]', 1, 'type A = any(X) & T[K]'],
    ['type A = any X & T | U', 1, 'type A = any(X) & T | U'],
  ])('print %j, its `any` taking %i names, as %j', (written, taken, printed) => {
    expect(formattedTaking(`${written}\n`, taken)).toBe(`${printed}\n`);
    expect(formatText(`${printed}\n`)).toBe(`${printed}\n`);
  });

  it.each([
    ['too long for one line', `type A = any ${'X'.repeat(50)} & ${'Y'.repeat(50)} & T?`, 2],
    ['a comment inside', 'fn f<T>(\n  v: any X # c\n    & T?,\n): ()', 1],
    ['too long under `-`', `type A = any ${'X'.repeat(60)} & ${'T'.repeat(60)} - Int`, 1],
  ])(
    'print a split `any` broken over lines (%s) as formatting that output again does',
    (_, written, taken) => {
      const once = formattedTaking(`${written}\n`, taken);
      expect(once).toContain('\n  ');
      expect(once === undefined ? undefined : formatText(once)).toBe(once);
    },
  );
});
