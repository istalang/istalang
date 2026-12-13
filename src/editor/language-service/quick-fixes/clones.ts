/**
 * Fixes writing or dropping a `clone` (proposal 25B, rules 2 and 4): wrap the expression where a
 * second holder appears, which marks the copy a later write pays as caused, or unwrap one that
 * counts for nothing. Every fix keeping a `clone` writes it through `cloneEdit`, so the text is one.
 */

import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { type AnchoredSpan, spanIn } from '../../../compiler/syntax/tree/positions.ts';
import type { Edit } from '../../../foundation/text/edits.ts';
import type { Fix } from './quick-fix.ts';

/** The edit wrapping the expression at `site` in a `clone`. */
export function cloneEdit(tree: SyntaxTree, site: AnchoredSpan): Edit {
  const wrapped = spanIn(tree, site);
  return { span: wrapped, text: `clone(${tree.source.text.slice(wrapped.start, wrapped.end)})` };
}

/** Wraps the expression where the extra holder appears (the diagnostic's first argument). */
export const writeClone: Fix<readonly [AnchoredSpan, ...unknown[]]> = ([site], _, { tree }) => [
  { kind: 'edits', title: 'Write a clone here', edits: [cloneEdit(tree, site)] },
];

/** Unwraps a `clone` counting for nothing: the call becomes its argument. */
export const dropClone: Fix<readonly [AnchoredSpan, AnchoredSpan, string]> = (
  [call, argument],
  _,
  { tree },
) => {
  const at = spanIn(tree, argument);
  return [
    {
      kind: 'edits',
      title: 'Drop the clone',
      edits: [{ span: spanIn(tree, call), text: tree.source.text.slice(at.start, at.end) }],
    },
  ];
};
