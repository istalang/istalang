/**
 * A relation of the reach state (index.ts) remembering which pairs only `clone`s or captured
 * variables' cells made (via.ts), over a plain `NodeRelation` of every pair and one of the plain
 * ones.
 */

import type { NodeId } from '../node-numbering.ts';
import type { NodeNumbering } from './node-numbering.ts';
import { NodeRelation } from './node-relation.ts';
import { joined, type Trace, through, unrelated, type Via } from './via.ts';

/**
 * A relation remembering which pairs only `clone`s or captured variables' cells made (via.ts): a
 * pair added through one is one until any other way adds it, which makes it plain for good. Its
 * trace stays, unread, once it is plain, so what it knows only grows along a path's joins.
 */
export class TracedRelation {
  readonly #all: NodeRelation;
  readonly #plain: NodeRelation;
  readonly #via = new Map<NodeId, Map<NodeId, Trace>>();

  constructor(numbering: NodeNumbering) {
    this.#all = new NodeRelation(numbering);
    this.#plain = new NodeRelation(numbering);
  }

  has(from: NodeId, to: NodeId): boolean {
    return this.#all.has(from, to);
  }

  /** What `from` is related to `to` through; none where plain, or unrelated. */
  viaOf(from: NodeId, to: NodeId): Via {
    if (!this.#all.has(from, to) || this.#plain.has(from, to)) {
      return undefined;
    }
    return this.#via.get(from)?.get(to) ?? unrelated;
  }

  /** Relates `from` to `to`: through what `via` says, else plainly. */
  add(from: NodeId, to: NodeId, via?: Via): void {
    this.#all.add(from, to);
    if (via === undefined) {
      this.#plain.add(from, to);
    } else if (!this.#plain.has(from, to)) {
      const row = this.#via.get(from) ?? new Map<NodeId, Trace>();
      this.#via.set(from, row);
      const known = row.get(to);
      row.set(to, known === undefined ? via : joined(known, via));
    }
  }

  targets(from: NodeId): readonly NodeId[] {
    return this.#all.targets(from);
  }

  delete(node: NodeId): void {
    this.#all.delete(node);
    this.#plain.delete(node);
    this.#via.delete(node);
    for (const row of this.#via.values()) {
      row.delete(node);
    }
  }

  join(other: TracedRelation): void {
    this.#all.join(other.#all);
    this.#plain.join(other.#plain);
    for (const [from, row] of other.#via) {
      const mine = this.#via.get(from) ?? new Map<NodeId, Trace>();
      this.#via.set(from, mine);
      for (const [to, via] of row) {
        const known = mine.get(to);
        mine.set(to, known === undefined ? via : joined(known, via));
      }
    }
  }

  size(): number {
    let values = 0;
    for (const row of this.#via.values()) {
      for (const via of row.values()) {
        values += via.clones.size + via.cells.size;
      }
    }
    return this.#all.size() + this.#plain.size() + values;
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
