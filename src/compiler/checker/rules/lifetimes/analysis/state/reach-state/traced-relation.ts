/**
 * A relation of the reach state (index.ts) remembering which pairs only `clone`s made (proposal
 * 25B, rule 2), with the values those `clone`s gave (via.ts), over a plain `NodeRelation` of every
 * pair and one of the plain ones.
 */

import type { NodeId } from '../node-numbering.ts';
import type { NodeNumbering } from './node-numbering.ts';
import { NodeRelation } from './node-relation.ts';
import { through, type Via } from './via.ts';

/**
 * A relation remembering which pairs only `clone`s made (proposal 25B, rule 2), with the values
 * those `clone`s gave (`via`): a pair added through a `clone` is one until any other way adds it,
 * which makes it plain for good. Its values stay, unread, once it is plain, so what it knows only
 * grows along a path's joins.
 */
export class TracedRelation {
  readonly #all: NodeRelation;
  readonly #plain: NodeRelation;
  readonly #via = new Map<NodeId, Map<NodeId, Set<NodeId>>>();

  constructor(numbering: NodeNumbering) {
    this.#all = new NodeRelation(numbering);
    this.#plain = new NodeRelation(numbering);
  }

  has(from: NodeId, to: NodeId): boolean {
    return this.#all.has(from, to);
  }

  /** The values the `clone`s alone relating `from` to `to` gave; none where plain, or unrelated. */
  viaClones(from: NodeId, to: NodeId): ReadonlySet<NodeId> | undefined {
    if (!this.#all.has(from, to) || this.#plain.has(from, to)) {
      return undefined;
    }
    return this.#via.get(from)?.get(to) ?? new Set();
  }

  /** Relates `from` to `to`: through the `clone`s that gave `via`, else plainly. */
  add(from: NodeId, to: NodeId, via?: ReadonlySet<NodeId>): void {
    this.#all.add(from, to);
    if (via === undefined) {
      this.#plain.add(from, to);
    } else if (!this.#plain.has(from, to)) {
      const row = this.#via.get(from) ?? new Map<NodeId, Set<NodeId>>();
      this.#via.set(from, row);
      row.set(to, new Set([...(row.get(to) ?? []), ...via]));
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
      for (const [to, via] of row) {
        const mine = this.#via.get(from) ?? new Map<NodeId, Set<NodeId>>();
        this.#via.set(from, mine);
        mine.set(to, new Set([...(mine.get(to) ?? []), ...via]));
      }
    }
  }

  size(): number {
    let values = 0;
    for (const row of this.#via.values()) {
      for (const via of row.values()) {
        values += via.size;
      }
    }
    return this.#all.size() + this.#plain.size() + values;
  }
}

/**
 * How `holder` holds `node`, as itself (`alias`) or by `reach`, but plainly: through the `clone`s
 * that gave these; `node` itself plainly. Asked only of a pair one of them relates.
 */
export function holdVia(
  { alias, reach }: { readonly alias: TracedRelation; readonly reach: TracedRelation },
  holder: NodeId,
  node: NodeId,
): Via {
  if (holder === node) {
    return undefined;
  }
  const byAlias = alias.has(holder, node) ? alias.viaClones(holder, node) : new Set<NodeId>();
  const byReach = reach.has(holder, node) ? reach.viaClones(holder, node) : new Set<NodeId>();
  return byAlias === undefined || byReach === undefined ? undefined : through(byAlias, byReach);
}
