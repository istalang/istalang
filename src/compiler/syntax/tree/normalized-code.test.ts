/**
 * Normalized code: what reformatting and comments leave alone, and where inner nodes stand in it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseText } from '../../parser/parse.test-kit.ts';
import type { SyntaxNode, SyntaxTree } from './index.ts';
import { normalizedCode } from './normalized-code.ts';
import { nodesUnder } from './traversal.ts';

/** The module's only top-level function, and the tree holding it. */
function onlyFunction(text: string): { readonly tree: SyntaxTree; readonly node: SyntaxNode } {
  const tree = parseText(text);
  const [node] = tree.root.items;
  if (node === undefined) {
    throw new Error('No item parsed.');
  }
  return { tree, node };
}

const codeOf = (text: string) => {
  const { tree, node } = onlyFunction(text);
  return normalizedCode(tree, node).text;
};

describe('normalizedCode', () => {
  it('takes out comments and layout, keeping a space only between two words', () => {
    expect(codeOf('fn f(x: Int) -> Int:\n  # twice\n  x  *  2  # done\n')).toBe(
      'fn f(x:Int)->Int:x*2',
    );
  });

  it('joins the code on both sides of a comment taken out', () => {
    expect(codeOf('fn f() -> Int:\n  1 +\n  # the rest\n  2\n')).toBe('fn f()->Int:1+2');
  });

  it('is the same however the code is laid out or commented', () => {
    const layouts = fc.constantFrom(' ', '  ', '\t');
    fc.assert(
      fc.property(layouts, layouts, fc.boolean(), (inner, outer, commented) => {
        const comment = commented ? `${outer}# note\n ` : '';
        const text = `fn f(a:${inner}Int,${outer}b: Int)${inner}->${outer}Int:\n ${comment} a${inner}+${outer}b\n`;
        expect(codeOf(text)).toBe('fn f(a:Int,b:Int)->Int:a+b');
      }),
    );
  });

  it('keeps the text of strings, templates and regexes verbatim', () => {
    expect(codeOf('fn f() -> String:\n  "a  b" + `c  ${ 1 }  d`\n')).toBe(
      'fn f()->String:"a  b"+`c  ${1}  d`',
    );
    expect(codeOf('fn f() -> String: "x "\n')).not.toBe(codeOf('fn f() -> String: "x"\n'));
    expect(codeOf('fn f() -> Regex: /a  b/\n')).toBe('fn f()->Regex:/a  b/');
  });

  // Equal normalized code is what a fingerprint and a position stand on (design §2): code meaning
  // another thing must not read as the same. Line breaks and indentation are structure here.
  it('keeps apart code whose blocks nest differently', () => {
    const inside = 'fn f(c: Bool) -> Int:\n  var x = 0\n  if c:\n    x = 1\n    x = x + 2\n  x\n';
    const after = 'fn f(c: Bool) -> Int:\n  var x = 0\n  if c:\n    x = 1\n  x = x + 2\n  x\n';
    expect(codeOf(inside)).not.toBe(codeOf(after));
  });

  it('keeps apart a statement beginning on a line of its own and the same joined to the one before', () => {
    const apart = 'fn f(a: Int, b: Int) -> Int:\n  a\n  -b\n';
    const joined = 'fn f(a: Int, b: Int) -> Int:\n  a-b\n';
    expect(codeOf(apart)).not.toBe(codeOf(joined));
  });

  it('keeps nodes starting together apart', () => {
    const { tree, node } = onlyFunction('fn f(x: Int) -> Int:\n  g(x).y\n');
    const code = normalizedCode(tree, node);
    const spelled = nodesUnder(tree, node)
      .filter((each) => each.kind === 'Call' || each.kind === 'MemberAccess')
      .map((each) => {
        const { start, end } = code.spanOf(each);
        return code.text.slice(start, end);
      });
    expect(spelled.toSorted()).toEqual(['g(x)', 'g(x).y']);
  });
});
