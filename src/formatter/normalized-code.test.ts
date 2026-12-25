/**
 * Normalized code: what the formatter's layout and comments leave alone, what structure changes,
 * and where inner nodes stand in it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import type { SyntaxNode, SyntaxTree } from '../compiler/syntax/tree/index.ts';
import { nodesUnder } from '../compiler/syntax/tree/traversal.ts';
import { formatTextWithin } from './format.ts';
import { normalizedCode } from './normalized-code.ts';

/** The module's first item, and the tree holding it. */
function firstItem(text: string): { readonly tree: SyntaxTree; readonly node: SyntaxNode } {
  const tree = parseText(text);
  const [node] = tree.root.items;
  if (node === undefined) {
    throw new Error('No item parsed.');
  }
  return { tree, node };
}

const codeOf = (text: string) => {
  const { tree, node } = firstItem(text);
  return normalizedCode(tree, node).text;
};

const codesOf = (text: string) => {
  const tree = parseText(text);
  return tree.root.items.map((item) => normalizedCode(tree, item).text);
};

const numeric = /^\d/u;

const wide = [
  'fn total(first: Int, second: Int, third: Int) -> Int:',
  '  const parts = [first, second, third, first + second, second + third, first + third]',
  '  const doubled = parts.map(fn(each: Int) -> Int: each * 2 + first * second + third)',
  '  if first > second and second > third and parts.length() > 3 or doubled.length() == 0:',
  '    return combine(first, second, third, first + second, second + third, third + first)',
  '  else:',
  '    return 0',
  '',
  'fn combine(a: Int, b: Int, c: Int, d: Int, e: Int, f: Int) -> Int: a + b + c + d + e + f',
  '',
].join('\n');

describe('normalizedCode', () => {
  it('is the same however the formatter wraps the code', () => {
    const plain = codesOf(wide);
    fc.assert(
      fc.property(fc.integer({ min: 12, max: 120 }), (width) => {
        const formatted = formatTextWithin(wide, width);
        expect(formatted).toBeTypeOf('string');
        expect(codesOf(formatted ?? '')).toEqual(plain);
      }),
    );
  });

  it('changes with any one token changed', () => {
    const plain = codesOf(wide).join('\n');
    const words = [...wide.matchAll(/\b[a-z]\w*\b|\d+/gu)];
    expect(words.length).toBeGreaterThan(50);
    for (const { 0: word, index } of words) {
      const swapped = numeric.test(word) ? '7' : `${word}z`;
      const edited = wide.slice(0, index) + swapped + wide.slice(index + word.length);
      expect(codesOf(edited).join('\n'), word).not.toBe(plain);
    }
  });

  it('drops comments, blank lines and the lines entries were written on', () => {
    const plain = codeOf('fn f(x: Int) -> Int:\n  const y = x * 2\n  y + 1\n');
    expect(
      codeOf('fn f(x: Int) -> Int:\n  # twice\n  const y = x  *  2 # done\n\n\n  y + 1\n'),
    ).toBe(plain);
    expect(codeOf('fn f() -> Int:\n  const x =\n    a: 1, b: 2\n  0\n')).toBe(
      codeOf('fn f() -> Int:\n  const x =\n    a: 1\n    b: 2\n  0\n'),
    );
  });

  it('leaves out what a type’s head asserts, and keeps what a trait’s extends', () => {
    const plain = codeOf('struct Version { major: Int }\n');
    expect(codeOf('struct Version implements Comparable & Stringable { major: Int }\n')).toBe(
      plain,
    );
    expect(codeOf('enum Level implements Stringable { Low, High }\n')).toBe(
      codeOf('enum Level { Low, High }\n'),
    );
    expect(codeOf('trait Ordered extends Comparable { fn rank(self: Self) -> Int }\n')).not.toBe(
      codeOf('trait Ordered { fn rank(self: Self) -> Int }\n'),
    );
  });

  it('tells structure apart', () => {
    const inside = codeOf('fn f(x: Bool):\n  if x:\n    g()\n    h()\n');
    const outside = codeOf('fn f(x: Bool):\n  if x:\n    g()\n  h()\n');
    expect(inside).not.toBe(outside);
    expect(codeOf('fn f(a: Int, b: Int) -> Int:\n  a\n  -b\n')).not.toBe(
      codeOf('fn f(a: Int, b: Int) -> Int:\n  a - b\n'),
    );
  });

  it('keeps the text of strings, templates and regexes as written', () => {
    expect(codeOf('fn f() -> String: "x "\n')).not.toBe(codeOf('fn f() -> String: "x"\n'));
    expect(codeOf('fn f() -> String: `c  ${ 1 }  d`\n')).toContain('`c  ${1}  d`');
    expect(codeOf('fn f() -> Regex: /a  b/\n')).toContain('/a  b/');
  });

  it('is the same at any depth', () => {
    const { tree, node } = firstItem(
      'fn outer():\n  if true:\n    const g = fn(x: Int) -> Int:\n      x + 1\n',
    );
    const lambda = nodesUnder(tree, node).find((each) => each.kind === 'Lambda');
    const top = firstItem('const g = fn(x: Int) -> Int:\n  x + 1\n');
    const alone = nodesUnder(top.tree, top.node).find((each) => each.kind === 'Lambda');
    expect(lambda && normalizedCode(tree, lambda).text).toBe(
      alone && normalizedCode(top.tree, alone).text,
    );
  });

  it('keeps nodes starting together apart', () => {
    const { tree, node } = firstItem('fn f(x: Int) -> Int:\n  g(x).y\n');
    const code = normalizedCode(tree, node);
    const spelled = nodesUnder(tree, node)
      .filter((each) => each.kind === 'Call' || each.kind === 'MemberAccess')
      .map((each) => {
        const span = code.spanOf(each);
        return span && code.text.slice(span.start, span.end);
      });
    expect(spelled.toSorted()).toEqual(['g(x)', 'g(x).y']);
  });

  it('spells a module with syntax errors', () => {
    const tree = parseText('fn f(x: Int) -> Int:\n  x +\n');
    const [node] = tree.root.items;
    expect(tree.diagnostics.length).toBeGreaterThan(0);
    expect(node && normalizedCode(tree, node).text).toBeTypeOf('string');
  });
});
