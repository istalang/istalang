import { describe, expect, it } from 'vitest';
import { parseText } from '../../parser/parse.test-kit.ts';
import { nodesUnder } from '../tree/traversal.ts';
import { bracesSiteOf, type FieldsNode } from './conditions.ts';

/** What each braces in `text`'s first declaration is by its site, outermost first. */
function sitesIn(text: string): readonly string[] {
  const tree = parseText(text);
  return nodesUnder(tree, tree.root)
    .filter((node): node is FieldsNode => node.kind === 'Fields')
    .map((node) => bracesSiteOf(tree, node));
}

describe('the kind a site gives braces (decision 32)', () => {
  it.each([
    ['an `any` operand', 'fn f(h: any({ x: Int })) -> Int: 1', ['condition']],
    ['a part of an `any` operand', 'fn f(h: any({ x: Int } & Named)) -> Int: 1', ['condition']],
    [
      'an `extends` operand’s type argument',
      'fn f<T extends Box<{ x: Int }>>(t: T) -> Int: 1',
      ['condition'],
    ],
    ['a bare condition’s type argument', 'fn f<T: Box<{ x: Int }>>(t: T) -> Int: 1', ['condition']],
  ])('is a condition at %s', (_, text, sites) => {
    expect(sitesIn(text)).toEqual(sites);
  });

  it.each([
    [
      'a trait’s argument in an `any` operand (§8.3)',
      'fn f(h: any(Holds<{ x: Int }>)) -> Int: 1',
      ['type'],
    ],
    ['a parameter’s type', 'fn f(p: { x: Int }) -> Int: 1', ['type']],
    ['a `within` operand', 'fn f<T: within Box<{ x: Int }>>(t: T) -> Int: 1', ['type']],
  ])('is a type at %s', (_, text, sites) => {
    expect(sitesIn(text)).toEqual(sites);
  });
});
