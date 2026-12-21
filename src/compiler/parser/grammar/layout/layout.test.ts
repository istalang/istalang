/**
 * Layout (§2.1, §10.1): indented and one-line bodies, `;` between statements, `{…}`
 * blocks with layout inside them even within parentheses, and annotations on their own lines.
 * A layout rule broken is a conformance test
 * (test/conformance/02-lexical-structure/01-source-text/).
 */

import { describe, expect, it } from 'vitest';
import type { Module } from '../../../syntax/declarations/index.ts';
import { spanIn } from '../../../syntax/tree/positions.ts';
import { dump } from '../../../syntax/tree/tree.test-kit.ts';
import {
  block,
  bodyOf,
  dumpClean,
  functionOf,
  ifThen,
  lines,
  moduleOf,
  parseAs,
  expressionStatement as statement,
} from '../../parse.test-kit.ts';

describe('bodies', () => {
  it.each([
    ['a one-line body', 'if a: b', statement(ifThen('a', bodyOf('b')))],
    [
      'an indented body',
      lines('if a:', '    b', '    c'),
      statement(ifThen('a', block(statement('b'), statement('c')))),
    ],
    [
      'nested blocks, the outer resuming after the inner',
      lines('if a:', '    if b:', '        c', '    d'),
      statement(ifThen('a', block(statement(ifThen('b', bodyOf('c'))), statement('d')))),
    ],
    [
      'statements separated by ";" on one line',
      lines('while a:', '    b; c'),
      `(While _ a ${block(statement('b'), statement('c'))})`,
    ],
    [
      'any indentation width, consistent within a block',
      lines('while a:', '  b', '  c'),
      `(While _ a ${block(statement('b'), statement('c'))})`,
    ],
  ])('parses %s', (_name, text, tree) => {
    expect(dumpClean('statement', text)).toBe(tree);
  });

  it('skips blank lines and comment lines inside a block', () => {
    const text = lines('fn f():', '    a', '', '    # note', '    b', 'fn g(): 1');
    expect(dumpClean('module', text)).toBe(
      moduleOf(
        functionOf('f', block(statement('a'), statement('b'))),
        functionOf('g', bodyOf('1')),
      ),
    );
  });
});

describe('if chains (§10.1)', () => {
  const chain = statement(
    `(If [(ConditionalBranch a ${bodyOf('1')}) (ConditionalBranch b ${bodyOf('2')})] (ElseClause ${bodyOf('3')}))`,
  );

  it.each([
    ['on one line', 'if a: 1 elif b: 2 else: 3'],
    ['over several lines', lines('if a:', '    1', 'elif b:', '    2', 'else: 3')],
  ])('continues %s', (_name, text) => {
    expect(dumpClean('statement', text)).toBe(chain);
  });

  it('continues a multi-line if used as a value at the column its line starts', () => {
    const text = lines('const x = if a:', '    1', 'else:', '    2');
    expect(dumpClean('statement', text)).toBe(
      `(VariableDeclaration [(NamePattern [x] [])] _ ${ifThen('a', bodyOf('1'), bodyOf('2'))})`,
    );
  });

  it('binds a dangling else to the nearest if on its column', () => {
    expect(dumpClean('statement', lines('if a: if b: 1', 'else: 2'))).toBe(
      statement(ifThen('a', block(statement(ifThen('b', bodyOf('1'), bodyOf('2')))))),
    );
  });
});

describe('block expressions', () => {
  it.each([
    ['on one line', '{ a; b }'],
    ['over several lines', lines('{', '    a', '    b', '}')],
    ['with the first statement on the brace line', lines('{ a', '  b }')],
  ])('parse %s', (_name, text) => {
    expect(dumpClean('statement', text)).toBe(
      statement(`(BlockExpression ${block(statement('a'), statement('b'))})`),
    );
  });

  it('keep layout inside them within parentheses', () => {
    const text = lines('f(fn(x): {', '    if x:', '        g()', '    h()', '})');
    expect(dumpClean('statement', text)).toBe(
      statement(
        `(Call f [(Lambda _ [(Parameter _ x _ _ _)] _ (BlockExpression ${block(
          statement(ifThen('x', bodyOf('(Call g [])'))),
          statement('(Call h [])'),
        )}))])`,
      ),
    );
  });

  it('nest multi-line blocks directly and inside call arguments', () => {
    const text = lines(
      '{',
      '    const f = fn(): {',
      '        a()',
      '        b()',
      '    }',
      '    retry(fn(): {',
      '        f()',
      '    }, 2)',
      '}',
    );
    expect(dumpClean('statement', text)).toBe(
      statement(
        `(BlockExpression ${block(
          `(VariableDeclaration [(NamePattern [f] [])] _ (Lambda _ [] _ (BlockExpression ${block(
            statement('(Call a [])'),
            statement('(Call b [])'),
          )})))`,
          statement(`(Call retry [(Lambda _ [] _ (BlockExpression ${bodyOf('(Call f [])')})) 2])`),
        )})`,
      ),
    );
  });
});

describe('annotations', () => {
  it('apply to the next item from a line of their own, and to the item after them on their line', () => {
    const text = lines('struct S:', '    @A', '    @B x: Int', '    y: Int');
    expect(dumpClean('module', text)).toBe(
      '(Module [(StructDeclaration S [] [(DeclaredField x (NamedType [Int] []) _ [(Annotation A) (Annotation B)]) (DeclaredField y (NamedType [Int] []) _)] [])])',
    );
  });

  it('after their item on its line are reported once and kept in an Invalid node, not on the item', () => {
    const parsed = parseAs('module', lines('struct S:', '    @A x: Int @B @C', '    y: Int'));
    expect(parsed.diagnostics.map(({ code }) => code)).toEqual([2147]);
    expect(dump(parsed, parsed.node)).toBe(
      '(Module [(StructDeclaration S [] [(DeclaredField x (NamedType [Int] []) _ [(Annotation A)]) ! (DeclaredField y (NamedType [Int] []) _)] [])])',
    );
  });

  it('wait on their own line for the next entry in braces, as in an indented block', () => {
    const text = lines('struct S {', '    @A', '    x: Int', '}');
    expect(dumpClean('module', text)).toBe(
      '(Module [(StructDeclaration S [] [(DeclaredField x (NamedType [Int] []) _ [(Annotation A)])] [])])',
    );
  });

  it('stay, with nothing to apply to, in the Invalid node covering them', () => {
    const parsed = parseAs('module', lines('fn f(): 1', '@A{x: 1}'));
    const last = (parsed.node as Module).items.at(-1);
    expect(last?.kind).toBe('Invalid');
    expect(last?.annotations?.map((annotation) => dump(parsed, annotation))).toEqual([
      '(Annotation (StructLiteral (NamedType [A] []) [(FieldInitializer x 1)]))',
    ]);
  });

  it('name a struct with type arguments, bare or before braces, and nothing else', () => {
    const text = lines('@Holds<T>', '@Keeps<(A, B)>{x: 1}', 'extern struct S<T>');
    expect(dumpClean('module', text)).toBe(
      '(Module [(ExternStructDeclaration _ S [(TypeBinder _ T _ _)] [] [] [(Annotation (TypeApplication Holds [(NamedType [T] [])])) (Annotation (StructLiteral (NamedType [Keeps] [(TupleType [(NamedType [A] []) (NamedType [B] [])])]) [(FieldInitializer x 1)]))])])',
    );
  });

  it('read type arguments before their item on its line, which no comparison goes on with', () => {
    expect(dumpClean('module', 'struct S<T> { @Tag<T> a: T }')).toBe(
      '(Module [(StructDeclaration S [(TypeBinder _ T _ _)] [(DeclaredField a (NamedType [T] []) _ [(Annotation (TypeApplication Tag [(NamedType [T] [])]))])] [])])',
    );
  });

  it("widen their item's span over them, a function's over its header", () => {
    const parsed = parseAs('module', lines('@A', 'fn f(): 1'));
    const [item] = (parsed.node as Module).items;
    expect(item && spanIn(parsed, item.span)).toEqual({ start: 0, end: '@A\nfn f():'.length });
  });
});
