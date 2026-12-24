/**
 * A relation of the reach state (index.ts) remembering which pairs only `clone`s, captured
 * variables' cells or types made (via.ts): a pair added through one is one until any other way adds
 * it, which makes it plain for good. Kept as a plain `NodeRelation` of every pair, one of the plain
 * ones, and one per source of a trace, of the pairs it is on (traced-row.ts); what a pair was
 * through stays, unread, once it is plain, so what the relation knows only grows along a path's
 * joins.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { memo } from '../../../../../../../foundation/structures/memo/index.ts';
import type { NodeId } from '../node-numbering.ts';
import type { NodeNumbering } from './node-numbering.ts';
import { NodeRelation } from './node-relation.ts';
import { sourcesOf, type TracedRow, type TraceSource, traceOf } from './traced-row.ts';
import { through, unrelated, type Via } from './via.ts';

export class TracedRelation {
  readonly #all: NodeRelation;
  readonly #plain: NodeRelation;
  readonly #through = new Map<TraceSource, NodeRelation>();
  readonly #numbering: NodeNumbering;

  constructor(numbering: NodeNumbering) {
    this.#all = new NodeRelation(numbering);
    this.#plain = new NodeRelation(numbering);
    this.#numbering = numbering;
  }

  has(from: NodeId, to: NodeId): boolean {
    return this.#all.has(from, to);
  }

  /** What `from` is related to `to` through; none where plain, or unrelated. */
  viaOf(from: NodeId, to: NodeId): Via {
    if (!this.#all.has(from, to) || this.#plain.has(from, to)) {
      return undefined;
    }
    return traceOf(
      [...this.#through].flatMap(([source, relation]) => (relation.has(from, to) ? [source] : [])),
    );
  }

  /** What `from` relates to. */
  row(from: NodeId): TracedRow {
    const traced = new Map<TraceSource, TypedFastBitSet>();
    for (const [source, relation] of this.#through) {
      const on = relation.row(from);
      if (on !== undefined) {
        traced.set(source, on);
      }
    }
    return {
      all: this.#all.row(from) ?? new TypedFastBitSet(),
      plain: this.#plain.row(from) ?? new TypedFastBitSet(),
      through: traced,
    };
  }

  /** Relates `from` to `to`: through what `via` says, else plainly. */
  add(from: NodeId, to: NodeId, via?: Via): void {
    if (this.#plain.has(from, to)) {
      return;
    }
    this.#all.add(from, to);
    if (via === undefined) {
      this.#plain.add(from, to);
    }
    for (const source of sourcesOf(via)) {
      this.#on(source).add(from, to);
    }
  }

  /** Relates `from` to all of `row`, as it says. */
  addRow(from: NodeId, row: TracedRow): void {
    this.#addRow(from, row, (relation, added) => relation.addRow(from, added));
  }

  /** Relates `from` to all of `row`, as it says, and each of those to `from` alike. */
  addRowBothWays(from: NodeId, row: TracedRow): void {
    this.#addRow(from, row, (relation, added) => {
      for (const number of added.array()) {
        relation.add(this.#numbering.nodeAt(number), from);
      }
      relation.addRow(from, added);
    });
  }

  /** Has `add` put into each relation what of `row` it doesn't hold of `from` yet. */
  #addRow(
    from: NodeId,
    row: TracedRow,
    add: (relation: NodeRelation, added: TypedFastBitSet) => void,
  ): void {
    const addTo = (relation: NodeRelation, bits: TypedFastBitSet) => {
      const known = relation.row(from);
      const added = known === undefined ? bits : bits.new_difference(known);
      if (!added.isEmpty()) {
        add(relation, added);
      }
    };
    addTo(this.#all, row.all);
    addTo(this.#plain, row.plain);
    const plain = this.#plain.row(from);
    for (const [source, on] of row.through) {
      const traced = plain === undefined ? on : on.new_difference(plain);
      if (!traced.isEmpty()) {
        addTo(this.#on(source), traced);
      }
    }
  }

  /** The pairs through `source`. */
  #on(source: TraceSource): NodeRelation {
    return memo(this.#through, source, () => new NodeRelation(this.#numbering));
  }

  targets(from: NodeId): readonly NodeId[] {
    return this.#all.targets(from);
  }

  delete(node: NodeId): void {
    this.#all.delete(node);
    this.#plain.delete(node);
    for (const relation of this.#through.values()) {
      relation.delete(node);
    }
  }

  join(other: TracedRelation): void {
    this.#all.join(other.#all);
    this.#plain.join(other.#plain);
    for (const [source, relation] of other.#through) {
      this.#on(source).join(relation);
    }
  }

  size(): number {
    return [this.#all, this.#plain, ...this.#through.values()].reduce(
      (sum, relation) => sum + relation.size(),
      0,
    );
  }
}

/**
 * How `holder` holds `node`, as itself (`alias`) or by `reach`: plainly, or through what both ways
 * it holds it are through; `node` itself plainly. Asked only of a pair one of them relates.
 */
export function holdVia(
  { alias, reach }: { readonly alias: TracedRelation; readonly reach: TracedRelation },
  holder: NodeId,
  node: NodeId,
): Via {
  if (holder === node) {
    return undefined;
  }
  const byAlias = alias.has(holder, node) ? alias.viaOf(holder, node) : unrelated;
  const byReach = reach.has(holder, node) ? reach.viaOf(holder, node) : unrelated;
  return byAlias === undefined || byReach === undefined ? undefined : through(byAlias, byReach);
}
