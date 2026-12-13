/**
 * What a test build records of each hold's cause (proposal 25B, rule 3): how many of a node's
 * holders `clone` made, so a write copying an `Array` or `Map` node fails unless all its holders but
 * one came from `clone`, the guarantee the checker's demands give (rule 2). A production run records
 * none (`Writes.checksCopyCauses`).
 *
 * - **A let-go can't tell which holder left**, since a holder's hold moves with its value: it takes
 *   a `clone` holder only once no other is left. So the record never counts fewer `clone` holders
 *   than the node has, and a check may miss an unmarked copy, never fail one the source asked for.
 * - **A copy takes its node's cause:** where `clone` made a second holder of the node a write
 *   copies, the copy's holds of the parts it shares are `clone`'s too, so a write through either
 *   into a part pays a copy the same `clone` asked for.
 * - **A pinned node** counts no holders, only its `clone` ones: a write copying one needs one.
 * - **The running lends' holds** a write discounts are its own (lends.ts), never a second holder.
 * - **A snapshot keeps the record** of the nodes it shares (snapshot/write.ts), so a `clone` before
 *   a commit still counts after the instance is read back.
 */

import { holdersOf } from '../../../../definition/values/builders.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
} from '../../../../definition/values/values.ts';
import { Panic } from '../../../natives/panic.ts';
import { isNode } from './node-counts.ts';

export class CopyCauses {
  /** How many of each node's holders `clone` made, where any did. */
  readonly #clones = new WeakMap<CompositeValue, number>();

  /** How many of `node`'s holders `clone` made, as far as the record knows. */
  clonesOf(node: CompositeValue): number {
    return this.#clones.get(node) ?? 0;
  }

  /** Notes that `clone` made another holder of `value`. */
  cloned(value: Value | undefined): void {
    if (isNode(value)) {
      this.#clones.set(value, this.clonesOf(value) + 1);
    }
  }

  /** Notes `count` more holders `clone` made of `node`, a snapshot's record read back. */
  restored(node: CompositeValue, count: number): void {
    this.#clones.set(node, this.clonesOf(node) + count);
  }

  /** After `node` lost a holder: no more of its holders came from `clone` than it has. */
  released(node: CompositeValue): void {
    const clones = this.#clones.get(node);
    if (clones !== undefined && clones > holdersOf(node)) {
      this.#clones.set(node, holdersOf(node));
    }
  }

  /**
   * Fails a write about to copy `node`, an `Array` or `Map` that more than one holder not made by
   * `clone` shares, not counting `lent` holds of the running lends.
   */
  copying(node: CompositeValue, lent: number): void {
    if (node.kind !== 'array' && node.kind !== 'map') {
      return;
    }
    const clones = this.clonesOf(node);
    const holders = holdersOf(node);
    const pinned = holders === Number.POSITIVE_INFINITY;
    if (pinned ? clones === 0 : holders - lent - clones > 1) {
      const what = node.kind === 'array' ? 'an array' : 'a map';
      throw new Panic(
        `A write copied ${what} another holder shares, no \`clone\` making either: write ` +
          '`clone(…)` where the second holder is made (proposal 25B, rule 2).',
      );
    }
  }

  /** `copy`, the copy a write made of `node`, holds the parts it shares with `node`'s cause. */
  copied(node: CompositeValue, copy: CompositeValue): void {
    if (this.clonesOf(node) === 0) {
      return;
    }
    for (const part of childValues(copy)) {
      this.cloned(part);
    }
  }
}
