/** Which functions the parser gives a `__context`, and that a reparse follows a body's edit. */
import { expect, it } from 'vitest';
import { createSourceText } from '../../../../foundation/text/source-text.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { SyntaxTree } from '../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import { lines, parseText } from '../../parse.test-kit.ts';
import { parse, scan } from '../../parse.ts';

/** Each function of `tree`, local ones included, by name: whether it takes a `__context`. */
function takers(tree: SyntaxTree): Record<string, boolean> {
  const functions = nodesUnder(tree, tree.root).filter(
    (node): node is FunctionDeclaration => node.kind === 'FunctionDeclaration',
  );
  return Object.fromEntries(functions.map((each) => [each.name.text, each.context !== undefined]));
}

it('gives a context to a named function whose body, or a function inside it, reads it', () => {
  const tree = parseText(
    lines(
      'fn reads() -> Caller?: __caller',
      'fn plain() -> Int: 1',
      'fn inLambda() -> fn() -> Caller?: fn() -> Caller?: __caller',
      'fn holding() -> Caller?:',
      '  fn local() -> Caller?: __caller',
      '  local()',
      'fn naming() -> Int: f(__caller: none)',
      'extern fn host() -> Int',
      'trait T:',
      '  fn provided(self: Self) -> Caller?: __caller',
    ),
  );
  expect(takers(tree)).toEqual({
    reads: true,
    plain: false,
    inLambda: true,
    holding: true,
    local: false,
    naming: false,
    host: false,
    provided: true,
  });
});

it('adds it after the written parameters, binding __caller, holding no text', () => {
  const tree = parseText('fn f(a: Int, ...rest: Array<Int>) -> Caller?: __caller');
  const [declaration] = tree.root.items;
  if (declaration?.kind !== 'FunctionDeclaration') {
    throw new Error('A function is parsed.');
  }
  expect(
    declaration.parameters.map((each) => each.kind === 'Parameter' && each.name?.text),
  ).toEqual(['a', 'rest']);
  const { context } = declaration;
  const pattern = context?.pattern;
  expect(context?.isImplicit).toBe(true);
  expect(
    pattern?.kind === 'StructPattern' &&
      pattern.fields.map((field) => field.kind === 'BindFieldPattern' && field.field.text),
  ).toEqual(['__caller']);
  expect(context?.defaultValue).toBeUndefined();
  expect(context?.span.from).toBe(context?.span.to);
});

it('reparses a header alike as taking a context, or not, as its edited body decides', () => {
  const before = 'fn f() -> Caller?: none\n';
  const after = 'fn f() -> Caller?: __caller\n';
  const parsed = (text: string, previous?: SyntaxTree) => {
    const source = createSourceText('example.ista', text);
    return parse(source, scan(source), previous);
  };
  const first = parsed(before);
  expect(takers(parsed(after, first))).toEqual({ f: true });
  expect(takers(parsed(before, parsed(after, first)))).toEqual({ f: false });
});
