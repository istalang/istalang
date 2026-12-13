/**
 * What a test build checks of copies' causes (proposal 25B, rule 3): every copy a write pays has a
 * `clone` as its cause. A production run checks none (`HolderTestMode.checksCopyCauses`).
 *
 * - **`clone` copies at once** in a test build, where production shares in O(1): its holder takes
 *   nodes of its own (definition/values/replacing.ts `copied`), told apart from every other holder
 *   by identity, the token rule 3 names. So two holders share a node only where no `clone` stands
 *   between them, and a write copying an `Array` or `Map` they share pays a copy no `clone` asked
 *   for: it fails.
 * - **Handles stay shared:** a `clone` copies values, never what a handle points at, so the copy
 *   holds the same run objects once more, and their disposal waits for both.
 * - **A pinned node** a write copies fails too: a `clone` of one is nodes of its own, unpinned.
 * - **A write still copies** where every write copies (`copiesEveryWrite`): a node with one holder
 *   past the running lends' holds (lends.ts) copies for no other holder, so passes.
 * - Rejected: counting `clone`'s holders per node. A write's own holder decides, and a count can't
 *   tell `a = xs; b = clone(xs); b.push(…)`, which `clone` caused, from
 *   `ys = clone(xs); zs = xs; zs.push(…)`, which it didn't; nor can a let-go tell which holder
 *   left. The copy at `clone` costs O(size), in test builds only.
 */

import type { CompositeValue } from '../../../../definition/values/values.ts';
import { Panic } from '../../../natives/panic.ts';
import { hasOneHolder } from './node-counts.ts';

/**
 * Fails a write about to copy `node`, an `Array` or `Map` another holder shares, not counting
 * `lent` holds of the running lends: no `clone` made that holder.
 */
export function checkCopyCause(node: CompositeValue, lent: number): void {
  if ((node.kind === 'array' || node.kind === 'map') && !hasOneHolder(node, lent)) {
    const what = node.kind === 'array' ? 'an array' : 'a map';
    throw new Panic(
      `A write copied ${what} another holder shares, no \`clone\` making either: write ` +
        '`clone(…)` where the second holder is made (proposal 25B, rule 2).',
    );
  }
}
