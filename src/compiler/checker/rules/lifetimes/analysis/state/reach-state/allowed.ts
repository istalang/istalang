/** What the reach state (index.ts) may relate, as the nodes' types allow: of a pair, and of a row. */

import { TypedFastBitSet } from 'typedfastbitset';
import { memo } from '../../../../../../../foundation/structures/memo/index.ts';
import type { NodeId } from '../node-numbering.ts';
import type { NodeNumbering } from './node-numbering.ts';
import { eitherRow, rowThrough, rowWithin, type TracedRow } from './traced-row.ts';
import { tracedThrough } from './via.ts';

/**
 * Which pairs the nodes' types allow at all (the declaration graph's answer): a relation they
 * forbid can't hold, so it is never added, whatever it would be inherited from. Which nodes what
 * is read out of them is followed back to (`whole`): only those `carriedBy` is asked of. And which
 * nodes are captured variables' cells (`cell`), whose every relation is through that cell (via.ts).
 */
export interface Allowed {
  readonly reach: (from: NodeId, to: NodeId) => boolean;
  readonly alias: (first: NodeId, second: NodeId) => boolean;
  readonly share: (first: NodeId, second: NodeId) => boolean;
  readonly whole: (node: NodeId) => boolean;
  readonly cell: (node: NodeId) => boolean;
}

export const anything: Allowed = {
  reach: () => true,
  alias: () => true,
  share: () => true,
  whole: () => true,
  cell: () => false,
};

/** The relations types may forbid a pair. */
type TypedRelation = 'reach' | 'alias' | 'share';

/** Nodes asked something, and those it holds of. */
interface Asked {
  readonly asked: TypedFastBitSet;
  readonly holds: TypedFastBitSet;
}

const noneAsked = (): Asked => ({ asked: new TypedFastBitSet(), holds: new TypedFastBitSet() });

/** What `Allowed` answers, of whole rows: each question asked of a pair or a node once an analysis. */
export class AllowedRows {
  readonly allowed: Allowed;
  readonly #numbering: NodeNumbering;
  readonly #pairs: Readonly<Record<TypedRelation, Map<NodeId, Asked>>> = {
    reach: new Map(),
    alias: new Map(),
    share: new Map(),
  };
  readonly #cells = noneAsked();

  constructor(allowed: Allowed, numbering: NodeNumbering) {
    this.allowed = allowed;
    this.#numbering = numbering;
  }

  /** Whether what is read out of `node` is followed back to it. */
  allowsWhole(node: NodeId): boolean {
    return this.allowed.whole(node);
  }

  /** Which of `bits` `node` may be in `relation` with. */
  within(relation: TypedRelation, node: NodeId, bits: TypedFastBitSet): TypedFastBitSet {
    const pairs = memo(this.#pairs[relation], node, noneAsked);
    return this.#holding(pairs, bits, (each) => this.allowed[relation](node, each));
  }

  /** `row`, what of it is a captured variable's cell through that cell too. */
  throughCells(row: TracedRow): TracedRow {
    const cells = this.#holding(this.#cells, row.all, this.allowed.cell);
    if (cells.isEmpty()) {
      return row;
    }
    const others = rowWithin(row, row.all.new_difference(cells));
    return cells
      .array()
      .map((number) =>
        rowThrough(
          rowWithin(row, new TypedFastBitSet([number])),
          tracedThrough('cell', this.#numbering.nodeAt(number)),
        ),
      )
      .reduce(eitherRow, others);
  }

  /** Which of `bits` `ask` holds of, asking only of those not asked before. */
  #holding(
    { asked, holds }: Asked,
    bits: TypedFastBitSet,
    ask: (node: NodeId) => boolean,
  ): TypedFastBitSet {
    for (const number of bits.new_difference(asked).array()) {
      asked.add(number);
      if (ask(this.#numbering.nodeAt(number))) {
        holds.add(number);
      }
    }
    return bits.new_intersection(holds);
  }
}
