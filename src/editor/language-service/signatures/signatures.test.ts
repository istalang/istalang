import { expect, it } from 'vitest';
import { checkProgram } from '../../../compiler/checker/check.ts';
import type { FunctionDeclaration } from '../../../compiler/syntax/declarations/functions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { formatTree } from '../../../formatter/format.ts';
import { mainProgram } from '../language-service.test-kit.ts';
import { signatureOf } from './signatures.ts';

it("prints every std function's head as the formatter does", () => {
  const { program } = mainProgram('');
  const checker = checkProgram(program);
  const heads = [...program.modules.values()]
    .filter(({ isStd }) => isStd === true)
    .flatMap(({ tree }) => {
      const formatted = formatTree(tree) ?? '';
      return nodesUnder(tree, tree.root)
        .filter((node): node is FunctionDeclaration => node.kind === 'FunctionDeclaration')
        .map((declaration) => {
          const { label } = signatureOf(checker, declaration);
          const named = label.indexOf(declaration.name.text) + declaration.name.text.length;
          return {
            formatted,
            head: `${declaration.isExtern ? 'extern ' : ''}${label.slice(0, named)}`,
          };
        });
    });
  expect(heads.some(({ head }) => head.includes('async '))).toBe(true);
  expect(heads.filter(({ formatted, head }) => !formatted.includes(head))).toEqual([]);
});

it('prints each type parameter as its binder writes it, with its condition (proposal 22)', () => {
  const { program } = mainProgram(
    [
      'trait Cmp { fn cmp(self: Self, other: Self) -> Int }',
      'fn f<T: Cmp, S, U exactly S, V in "a" | "b", W: { x: Int }>(t: T, u: U, v: V, w: W) -> T: t',
    ].join('\n'),
  );
  const checker = checkProgram(program);
  const declaration = [...program.modules.values()]
    .filter(({ isStd }) => isStd !== true)
    .flatMap(({ tree }) => nodesUnder(tree, tree.root))
    .find(
      (node): node is FunctionDeclaration =>
        node.kind === 'FunctionDeclaration' && node.name.text === 'f',
    );
  expect(declaration && signatureOf(checker, declaration).label).toBe(
    'fn f<T: Cmp, S, U exactly S, V in "a" | "b", W: { x: Int }>(t: T, u: U, v: V, w: W) -> T',
  );
});
