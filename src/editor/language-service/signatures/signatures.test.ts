import { expect, it } from 'vitest';
import { checkProgram } from '../../../compiler/checker/wiring/program/program-checking.ts';
import type { FunctionDeclaration } from '../../../compiler/syntax/declarations/functions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { formatTree } from '../../../formatter/format.ts';
import { mainProgram } from '../language-service.test-kit.ts';
import { signatureOf } from './signatures.ts';

/** Where the `<…>` starting at `from` in `label` ends, `from` itself where none starts there. */
function genericsEnd(label: string, from: number): number {
  let depth = 0;
  for (let index = from; index < label.length; index += 1) {
    const char = label[index];
    // A function type's `->` inside a condition opens and closes nothing.
    if (char === '<') {
      depth += 1;
    } else if (char === '>' && label[index - 1] !== '-') {
      depth -= 1;
    }
    if (depth === 0) {
      return index === from ? from : index + 1;
    }
  }
  return label.length;
}

/** A head's `confined`, which comes before `extern`, if it writes one. */
const confinedPrefix = /^(?<confined>confined )?/u;

it("prints every std function's head, its type parameters too, as the formatter does", () => {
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
          const head = label.slice(0, genericsEnd(label, named));
          // The label leaves `extern` out, which the formatter prints after `confined`.
          return {
            formatted,
            head: declaration.isExtern ? head.replace(confinedPrefix, '$<confined>extern ') : head,
          };
        });
    });
  expect(heads.some(({ head }) => head.includes('async '))).toBe(true);
  expect(heads.some(({ head }) => head.includes(': Comparable>'))).toBe(true);
  expect(heads.filter(({ formatted, head }) => !formatted.includes(head))).toEqual([]);
});

it('prints each type parameter as its binder writes it, with its condition (proposal 22)', () => {
  const { program } = mainProgram(
    [
      'trait Cmp { fn cmp(self: Self, other: Self) -> Int }',
      'fn f<T: Cmp, S, U exactly S, V in "a" | "b" = "a", W: { x: Int }>(t: T, u: U, v: V, w: W) -> T: t',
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
    'fn f<T: Cmp, S, U exactly S, V in "a" | "b" = "a", W: { x: Int }>(t: T, u: U, v: V, w: W) -> T',
  );
});

it('prints an unmarked async head as written, its implicit mark left out (§9.2)', () => {
  const { program } = mainProgram('async fn pause(x: Int) -> Int: x');
  const checker = checkProgram(program);
  const declaration = [...program.modules.values()]
    .filter(({ isStd }) => isStd !== true)
    .flatMap(({ tree }) => nodesUnder(tree, tree.root))
    .find((node): node is FunctionDeclaration => node.kind === 'FunctionDeclaration');
  expect(declaration && signatureOf(checker, declaration).label).toBe(
    'async fn pause(x: Int) -> Int',
  );
});
