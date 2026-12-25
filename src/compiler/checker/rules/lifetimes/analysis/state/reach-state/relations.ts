/**
 * The relations of the reach state (index.ts), and what adding to one adds to the others: reach and
 * alias imply share; what comes to reach or alias a value holds what that was read out of; and a
 * captured variable's cell traces every pair it is in (via.ts). Each adds only the pairs the nodes'
 * types allow (allowed.ts).
 *
 * - **By the row** (traced-row.ts) where a node comes to relate to what another does, which adds
 *   mostly what holds already; **by the pair** where each pair is of its own. Both add alike
 *   (relations.test.ts). Rejected: a pair as a row of one, whose sets of bits cost an analysis a
 *   third more.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import type { NodeId } from '../node-numbering.ts';
import type { Allowed, AllowedRows } from './allowed.ts';
import type { NodeNumbering } from './node-numbering.ts';
import { NodeRelation } from './node-relation.ts';
import { TracedRelation } from './traced-relation.ts';
import { rowThrough, rowWithin, type TracedRow } from './traced-row.ts';
import { through, tracedThrough, type Via } from './via.ts';

export class Relations {
  readonly reach: TracedRelation;
  readonly alias: TracedRelation;
  readonly share: TracedRelation;
  /** What each node was read out of. */
  readonly wholes: NodeRelation;
  /** What each node was moved out of. */
  readonly moved: NodeRelation;
  readonly #numbering: NodeNumbering;
  readonly #allowed: Allowed;
  readonly #rows: AllowedRows;

  constructor(numbering: NodeNumbering, rows: AllowedRows) {
    this.#numbering = numbering;
    this.#allowed = rows.allowed;
    this.#rows = rows;
    this.reach = new TracedRelation(numbering);
    this.alias = new TracedRelation(numbering);
    this.share = new TracedRelation(numbering);
    this.wholes = new NodeRelation(numbering);
    this.moved = new NodeRelation(numbering);
  }

  join(other: Relations): void {
    this.reach.join(other.reach);
    this.alias.join(other.alias);
    this.share.join(other.share);
    this.wholes.join(other.wholes);
    this.moved.join(other.moved);
  }

  size(): number {
    return this.#each().reduce((sum, relation) => sum + relation.size(), 0);
  }

  delete(node: NodeId): void {
    for (const relation of this.#each()) {
      relation.delete(node);
    }
  }

  #each(): readonly (TracedRelation | NodeRelation)[] {
    return [this.reach, this.alias, this.share, this.wholes, this.moved];
  }

  /** What of `row` is none of `apart`, which this numbers none of: rows list nodes as numbered. */
  rowWithout(row: TracedRow, apart: ReadonlySet<NodeId>): TracedRow {
    const kept = row.all.clone();
    for (const node of apart) {
      this.#leaveOut(kept, node);
    }
    return rowWithin(row, kept);
  }

  /** The bits of `nodes`, each numbered now if it wasn't. */
  bitsOf(nodes: Iterable<NodeId>): TypedFastBitSet {
    return new TypedFastBitSet([...nodes].map((node) => this.#numbering.number(node)));
  }

  /** `from` comes to reach `to`, itself only where it is `live`; through what `via` says. */
  addReach(
    from: NodeId,
    to: NodeId,
    { live, via }: { readonly live: boolean; readonly via: Via },
  ): void {
    if ((from !== to || live) && this.#allowed.reach(from, to)) {
      const traced = this.#throughCells(via, from);
      this.reach.add(from, to, traced);
      this.addShare(from, to, traced);
      this.carry(from, to);
    }
  }

  /** `from` comes to reach all of `row`, as `addReach` relates it to one. */
  addReachRow(from: NodeId, row: TracedRow, live: boolean): void {
    const reached = this.#rows.within('reach', from, row.all);
    if (!live) {
      this.#leaveOut(reached, from);
    }
    if (!reached.isEmpty()) {
      const traced = rowThrough(rowWithin(row, reached), this.#throughCells(undefined, from));
      this.reach.addRow(from, traced);
      this.addShareRow(from, traced);
      this.#carryFrom(from, reached);
    }
  }

  /**
   * `first` and `second` alias, and `first` holds some of what `second` was read out of, where
   * their types let them alias; whether they did.
   */
  addAlias(first: NodeId, second: NodeId, via: Via): boolean {
    if (first === second || !this.#allowed.alias(first, second)) {
      return false;
    }
    const traced = this.#throughCells(via, first, second);
    this.alias.add(first, second, traced);
    this.alias.add(second, first, traced);
    this.addShare(first, second, traced);
    this.carry(first, second);
    return true;
  }

  /** `first` aliases all of `row`, as `addAlias` relates it to one; those it does. */
  addAliasRow(first: NodeId, row: TracedRow): readonly NodeId[] {
    const aliased = this.#rows.within('alias', first, row.all);
    this.#leaveOut(aliased, first);
    if (!aliased.isEmpty()) {
      const traced = this.#rowThroughCells(first, rowWithin(row, aliased));
      this.alias.addRowBothWays(first, traced);
      this.addShareRow(first, traced);
      this.#carryFrom(first, aliased);
    }
    return aliased.array().map((number) => this.#numbering.nodeAt(number));
  }

  addShare(first: NodeId, second: NodeId, via: Via): void {
    if (first !== second && this.#allowed.share(first, second)) {
      const traced = this.#throughCells(via, first, second);
      this.share.add(first, second, traced);
      this.share.add(second, first, traced);
    }
  }

  /** `first` shares with all of `row`, as `addShare` relates it to one. */
  addShareRow(first: NodeId, row: TracedRow): void {
    const shared = this.#rows.within('share', first, row.all);
    this.#leaveOut(shared, first);
    if (!shared.isEmpty()) {
      this.share.addRowBothWays(first, this.#rowThroughCells(first, rowWithin(row, shared)));
    }
  }

  /** `node` comes to reach or hold `other`: what that was read out of, `node` holds some of. */
  carry(node: NodeId, other: NodeId): void {
    this.wholes.addAllOf(node, other);
  }

  #carryFrom(node: NodeId, others: TypedFastBitSet): void {
    for (const source of this.wholes.sources()) {
      if (this.#isIn(others, source)) {
        this.carry(node, source);
      }
    }
  }

  /** `via`, and through each of `nodes` that is a captured variable's cell. */
  #throughCells(via: Via, ...nodes: readonly NodeId[]): Via {
    const cells = nodes.filter((node) => this.#allowed.cell(node));
    return cells.length === 0
      ? via
      : through(via, ...cells.map((cell) => tracedThrough('cell', cell)));
  }

  /** `row`, `node`'s, through whichever of a pair's two is a captured variable's cell. */
  #rowThroughCells(node: NodeId, row: TracedRow): TracedRow {
    return this.#rows.throughCells(rowThrough(row, this.#throughCells(undefined, node)));
  }

  #isIn(bits: TypedFastBitSet, node: NodeId): boolean {
    const number = this.#numbering.numberOf(node);
    return number !== undefined && bits.has(number);
  }

  #leaveOut(bits: TypedFastBitSet, node: NodeId): void {
    const number = this.#numbering.numberOf(node);
    if (number !== undefined && bits.has(number)) {
      bits.remove(number);
    }
  }
}
