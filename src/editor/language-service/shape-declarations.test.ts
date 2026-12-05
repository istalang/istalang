/**
 * A `shape` declaration is read by the editor as a struct declaration is (proposal 22, Rule 1;
 * phases.md §5: it joins every hand list of declaration kinds): its name is highlighted as a
 * declaration, its block folds, and a hover on its name shows it. Each case runs for a struct and
 * a shape, so what differs is the declaration kind alone.
 */

import { describe, expect, it } from 'vitest';
import { textOf } from '../../foundation/text/span.ts';
import { hoverAt } from './hover/index.ts';
import { programAt, treeOf } from './language-service.test-kit.ts';
import { foldingRangesOf } from './outline/folding.ts';
import { semanticTokensOf } from './semantic-tokens/semantic-tokens.ts';

describe.each([['struct'], ['shape']] as const)('a %s declaration in the editor', (kind) => {
  it('highlights its declared name as what it declares: a shape as a condition, as a trait is', () => {
    const tree = treeOf(`${kind} Pair:`, '  first: Int', 'fn f<S: Pair>(s: S) -> Int: 0');
    const tokens = semanticTokensOf(tree).map(({ span, type }) => [
      textOf(tree.source, span),
      type,
    ]);
    expect(tokens).toContainEqual(['Pair', kind === 'shape' ? 'interface' : 'struct']);
  });

  it('folds from the line naming it', () => {
    const tree = treeOf(`${kind} Pair:`, '  first: Int', '  second: Int');
    expect(foldingRangesOf(tree)).toEqual([{ start: 0, end: 2 }]);
  });

  it('shows its declaration on hover over a use of its name', () => {
    const at = programAt(
      `${kind} Pair:`,
      '  first: Int',
      '  second: Int',
      '',
      'fn f<S: Pa‸ir>(s: S) -> Int: 0',
    );
    expect(hoverAt(at.program, at.module, at.offset)?.code).toEqual([
      `${kind} Pair { first: Int, second: Int }`,
    ]);
  });
});
