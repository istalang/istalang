/**
 * The state of the lifetime analysis at one point of a body (design.md §5.2): which values may
 * reach which, alias, share, and are reachable from code the body doesn't see. Its values are
 * nodes: the body's variables and temporaries, the cells of captured `let`s, the parts a read
 * names, and its inputs as it was given them (analysis/index.ts names them).
 *
 * - **`a ⇝ b` (reach):** some handle reachable through what `a` holds is one `b` holds directly.
 *   **Alias:** `a` and `b` hold one handle directly. **Share:** they reach one handle at all, so
 *   reach and alias imply share. All are may-relations: a pair absent is a pair that can't hold.
 * - **Read out of:** what a value was read out of, and what that was, kept whole when a temporary
 *   in between ends; and what comes to reach or hold such a value holds it too, so a part stored
 *   in a handle and read back out is still one. Share has no direction, and `a ⇝ b` holds both
 *   for a part `b` read out of `a` and for a value `b` written into `a`; only the part's reach is
 *   some of `a`'s (`carriedBy`). A relation by types may be either, so it is both.
 * - **Escaped:** what callers, other executions or unseen code may also reach.
 * - **Moved out of** (the `nodes` grain's, proposal 25B, rule 5): what a value was removed from.
 * - **Updates are weak.** A node's own relations are replaced only when it is given a new value
 *   (`fresh`); what a write adds to what reaches its holder is only ever added, since the holder's
 *   other paths still stand.
 * - **Through `clone`s alone** (proposal 25B, rule 2): a `clone`'s value shares with what it was
 *   cloned from by pairs that remember the values the `clone`s gave (`via`), and so does every pair
 *   derived through one (`through`); any other way of adding a pair makes it plain for good. The
 *   copy demands take a holder found only so as a `clone`'s partner (../../copy-openings/index.ts).
 * - **Through a captured variable's cell:** a cell holds the variable's value as its storage, so
 *   every pair a cell is in is through it, and so is every pair derived through one (via.ts): what
 *   reaches a value through a cell alone, a closure that captured it, what holds that closure, or
 *   what code nobody sees relates to the cell, the copy demands count as no second holder of it.
 * - Mutable, so one operation's update is no copy; the runner copies at each block's start
 *   (`clone`), and paths join by union.
 */

import type { NodeId } from '../node-numbering.ts';
import { type Allowed, anything } from './allowed.ts';
import { NodeNumbering } from './node-numbering.ts';
import { NodeRelation } from './node-relation.ts';
import { holdVia, TracedRelation } from './traced-relation.ts';
import { type Trace, through, throughCell, type Via } from './via.ts';

export class ReachState {
  readonly #numbering: NodeNumbering;
  readonly #reach: TracedRelation;
  readonly #alias: TracedRelation;
  readonly #share: TracedRelation;
  readonly #wholes: NodeRelation;
  readonly #moved: NodeRelation;
  readonly #escaped = new Set<NodeId>();
  readonly #leaked = new Set<NodeId>();
  readonly #live = new Set<NodeId>();

  readonly #allowed: Allowed;

  /** A state relating nothing; its copies and joins share `numbering`, one per analysis. */
  constructor(allowed: Allowed = anything, numbering = new NodeNumbering()) {
    this.#allowed = allowed;
    this.#numbering = numbering;
    this.#reach = new TracedRelation(numbering);
    this.#alias = new TracedRelation(numbering);
    this.#share = new TracedRelation(numbering);
    this.#wholes = new NodeRelation(numbering);
    this.#moved = new NodeRelation(numbering);
  }

  clone(): ReachState {
    const copy = new ReachState(this.#allowed, this.#numbering);
    copy.join(this);
    return copy;
  }

  /** Joins `other`, a state of the same analysis, in; whether anything was added. */
  join(other: ReachState): boolean {
    const before = this.size();
    this.#reach.join(other.#reach);
    this.#alias.join(other.#alias);
    this.#share.join(other.#share);
    this.#wholes.join(other.#wholes);
    this.#moved.join(other.#moved);
    for (const each of other.#escaped) {
      this.#escaped.add(each);
    }
    for (const each of other.#leaked) {
      this.#leaked.add(each);
    }
    for (const each of other.#live) {
      this.#live.add(each);
    }
    return this.size() !== before;
  }

  /** How many facts the state holds; it only grows along a path's joins. */
  size(): number {
    return (
      this.#reach.size() +
      this.#alias.size() +
      this.#share.size() +
      this.#wholes.size() +
      this.#moved.size() +
      this.#escaped.size +
      this.#leaked.size +
      this.#live.size
    );
  }

  isLive(node: NodeId): boolean {
    return this.#live.has(node);
  }

  live(): readonly NodeId[] {
    return [...this.#live];
  }

  isEscaped(node: NodeId): boolean {
    return this.#escaped.has(node);
  }

  escaped(): readonly NodeId[] {
    return [...this.#escaped].filter((node) => this.#live.has(node));
  }

  /** What the body handed code it doesn't see, which that code may keep and reach again. */
  leaked(): readonly NodeId[] {
    return [...this.#leaked].filter((node) => this.#live.has(node));
  }

  reaches(from: NodeId, to: NodeId): boolean {
    return this.#reach.has(from, to);
  }

  aliases(first: NodeId, second: NodeId): boolean {
    return first === second || this.#alias.has(first, second);
  }

  shares(first: NodeId, second: NodeId): boolean {
    return first === second || this.#share.has(first, second);
  }

  /**
   * Whether `whole` reaching something may be `value` reaching it: `value` is it, reaches it, was
   * read out of it, or shares with it other than by `whole` reaching it, as a value written into
   * `whole` does, whose own reach is none of `whole`'s.
   */
  carriedBy(value: NodeId, whole: NodeId): boolean {
    return (
      this.aliases(value, whole) ||
      this.reaches(value, whole) ||
      [whole, ...this.aliasesOf(whole)].some((each) => this.#wholes.has(value, each)) ||
      (this.shares(value, whole) && !this.reaches(whole, value))
    );
  }

  /** `part` may be read out of `whole`: of what `whole` and its aliases are, and were read out of. */
  addWhole(part: NodeId, whole: NodeId): void {
    for (const each of [whole, ...this.aliasesOf(whole)]) {
      if (each !== part && this.#allowed.whole(each)) {
        this.#wholes.add(part, each);
      }
      this.#carry(part, each);
    }
  }

  /** `node` comes to reach or hold `other`: what that was read out of, `node` holds some of. */
  #carry(node: NodeId, other: NodeId): void {
    this.#wholes.addAllOf(node, other);
  }

  /** Whether `value` may reach or be what `holder` holds directly: writing it in closes a cycle. */
  closes(holder: NodeId, value: NodeId): boolean {
    return this.reaches(value, holder) || this.aliases(value, holder);
  }

  /**
   * How `holder` holds `node`, as itself or by reach: plainly, through `clone`s alone or captured
   * variables' cells (via.ts), or not at all (`false`).
   */
  heldBy(holder: NodeId, node: NodeId): 'plain' | Trace | false {
    if (!(this.aliases(holder, node) || this.reaches(holder, node))) {
      return false;
    }
    return this.#holdVia(holder, node) ?? 'plain';
  }

  /** What `first` shares with `second` through (via.ts); none where plain. */
  sharedVia(first: NodeId, second: NodeId): Via {
    return this.#share.viaOf(first, second);
  }

  /** What `from` reaches `to` through (via.ts); none where plain. */
  reachedVia(from: NodeId, to: NodeId): Via {
    return this.#reach.viaOf(from, to);
  }

  #holdVia(holder: NodeId, node: NodeId): Via {
    return holdVia({ alias: this.#alias, reach: this.#reach }, holder, node);
  }

  /** The nodes `node` may reach. */
  reachedFrom(node: NodeId): readonly NodeId[] {
    return this.#reach.targets(node);
  }

  /** The nodes `node` may alias. */
  aliasesOf(node: NodeId): readonly NodeId[] {
    return this.#alias.targets(node);
  }

  /** The nodes `node` may share with. */
  sharesOf(node: NodeId): readonly NodeId[] {
    return this.#share.targets(node);
  }

  /** Ends `node`'s value: it relates to nothing, and is no longer live. */
  kill(node: NodeId): void {
    for (const relation of [this.#reach, this.#alias, this.#share, this.#wholes, this.#moved]) {
      relation.delete(node);
    }
    this.#escaped.delete(node);
    this.#leaked.delete(node);
    this.#live.delete(node);
  }

  /** Gives `node` a new value, related to nothing yet. */
  fresh(node: NodeId): void {
    this.kill(node);
    this.#live.add(node);
  }

  addReach(from: NodeId, to: NodeId, via?: Via): void {
    if ((from !== to || this.#live.has(from)) && this.#allowed.reach(from, to)) {
      const traced = this.#throughCells(via, from);
      this.#reach.add(from, to, traced);
      this.addShare(from, to, traced);
      this.#carry(from, to);
    }
  }

  /** `via`, and through each of `nodes` that is a captured variable's cell (via.ts). */
  #throughCells(via: Via, ...nodes: readonly NodeId[]): Via {
    const cells = nodes.filter((node) => this.#allowed.cell(node));
    return cells.length === 0 ? via : through(via, ...cells.map(throughCell));
  }

  addAlias(first: NodeId, second: NodeId, via?: Via): void {
    if (this.#aliased(first, second, via)) {
      this.#carry(second, first);
    }
  }

  /**
   * `first` and `second` alias, and `first` holds some of what `second` was read out of, where
   * their types let them alias; whether they did.
   */
  #aliased(first: NodeId, second: NodeId, via?: Via): boolean {
    if (first === second || !this.#allowed.alias(first, second)) {
      return false;
    }
    const traced = this.#throughCells(via, first, second);
    this.#alias.add(first, second, traced);
    this.#alias.add(second, first, traced);
    this.addShare(first, second, traced);
    this.#carry(first, second);
    return true;
  }

  addShare(first: NodeId, second: NodeId, via?: Via): void {
    if (first !== second && this.#allowed.share(first, second)) {
      const traced = this.#throughCells(via, first, second);
      this.#share.add(first, second, traced);
      this.#share.add(second, first, traced);
    }
  }

  /** `into` is a copy of `from`: one value, related as it is. */
  copy(into: NodeId, from: NodeId): void {
    if (into === from) {
      return;
    }
    this.fresh(into);
    this.addAlias(into, from);
    this.#contained(into, from);
  }

  /** Whether `part` was read out of `whole`, or out of what was read out of it. */
  isReadOutOf(part: NodeId, whole: NodeId): boolean {
    return this.#wholes.has(part, whole);
  }

  /** What `value` may have been moved out of (the banner). */
  movedOutOf(value: NodeId): readonly NodeId[] {
    return this.#moved.targets(value);
  }

  moveOut(value: NodeId, whole: NodeId): void {
    this.#moved.add(value, whole);
  }

  /**
   * `into` was read and moved out of `from`: reaching what `from` reaches, reached by what shares
   * with `from` but holds none of it; a holder of `from` beside the place made the removal copy.
   */
  readMovedOut(into: NodeId, from: NodeId): void {
    const reached = this.reachedFrom(from).filter((each) => each !== into);
    const shared = this.sharesOf(from)
      .filter((each) => each !== into && this.#live.has(each))
      .filter((each) => !(this.reaches(each, from) || this.aliases(each, from)));
    for (const each of reached) {
      this.addReach(into, each, this.#reach.viaOf(from, each));
      this.addAlias(into, each, this.#reach.viaOf(from, each));
    }
    for (const each of shared) {
      this.addReach(each, into, this.#share.viaOf(from, each));
      this.addShare(into, each, this.#share.viaOf(from, each));
    }
    this.#moved.add(into, from);
  }

  /** `into` holds directly what `part` holds directly, as a struct or array made of it does. */
  contain(into: NodeId, part: NodeId): void {
    this.addAlias(into, part);
    this.#contained(into, part);
  }

  /** What `into` gets of `part`'s relations when it holds what `part` holds directly. */
  #contained(into: NodeId, part: NodeId, apart?: ReadonlySet<NodeId>): void {
    const kept = (each: NodeId) => apart?.has(each) !== true;
    // `into` takes what each alias was read out of before any alias takes `into`'s, so every alias
    // gets the same, whatever order they come in.
    const aliased = this.aliasesOf(part)
      .filter(kept)
      .filter((each) => this.#aliased(into, each, this.#alias.viaOf(part, each)));
    for (const each of aliased) {
      this.#carry(each, into);
    }
    for (const each of this.reachedFrom(part).filter(kept)) {
      this.addReach(into, each, this.#reach.viaOf(part, each));
    }
    for (const each of [...this.#live].filter((live) => kept(live) && this.reaches(live, part))) {
      this.addReach(each, into, this.#reach.viaOf(each, part));
    }
    for (const each of this.sharesOf(part).filter(kept)) {
      this.addShare(into, each, this.#share.viaOf(part, each));
    }
    this.#moved.addAllOf(into, part);
    if (this.#escaped.has(part)) {
      this.#escaped.add(into);
    }
  }

  /**
   * `into`, a handle made just now, holds `part` in its cell, through what `via` says: a closure
   * holds a captured variable's cell as that variable's storage (via.ts).
   */
  hold(into: NodeId, part: NodeId, via?: Via): void {
    this.addReach(into, part, via);
    for (const each of this.reachedFrom(part)) {
      this.addReach(into, each, through(via, this.#reach.viaOf(part, each)));
    }
    for (const each of this.aliasesOf(part)) {
      this.addReach(into, each, through(via, this.#alias.viaOf(part, each)));
    }
    for (const each of this.sharesOf(part)) {
      this.addShare(into, each, through(via, this.#share.viaOf(part, each)));
    }
  }

  /**
   * `into` may reach something `node` reaches: it shares with `node`, and with what reaches or
   * holds `node`, which reaches that too; and holds some of what `node` was read out of. A `clone`
   * shares so through the value it gave (`via`).
   */
  share(into: NodeId, node: NodeId, via?: Via): void {
    this.addShare(into, node, via);
    this.#carry(into, node);
    for (const each of this.#live) {
      if (each !== into && (this.reaches(each, node) || this.aliases(each, node))) {
        this.addShare(into, each, through(via, this.#holdVia(each, node)));
      }
    }
  }

  /**
   * `into` is something reachable through `from`'s handles: a cell's value, a future's; related to
   * none of `apart`, which are other parts of `from`.
   */
  readThrough(into: NodeId, from: NodeId, apart?: ReadonlySet<NodeId>): void {
    const kept = (each: NodeId) => each !== into && apart?.has(each) !== true;
    const reached = this.reachedFrom(from).filter(kept);
    const shared = this.sharesOf(from).filter(kept);
    // Share holds only between live values, and both ways. What `from` only reaches could reach
    // `into` only through a cycle, which the write closing it relates itself (`link`).
    const reachedOnly = (each: NodeId) =>
      this.reaches(from, each) && !this.reaches(each, from) && !this.aliases(each, from);
    const sharing = [from, ...shared].filter(
      (each) => kept(each) && this.#live.has(each) && !reachedOnly(each),
    );
    this.addReach(from, into);
    this.addWhole(into, from);
    for (const each of reached) {
      this.addReach(into, each, this.#reach.viaOf(from, each));
      this.addAlias(into, each, this.#reach.viaOf(from, each));
    }
    for (const each of sharing) {
      this.addReach(each, into, this.#share.viaOf(each, from));
    }
    for (const each of shared) {
      this.addShare(into, each, this.#share.viaOf(from, each));
    }
    if (this.#escaped.has(from)) {
      this.#escaped.add(into);
    }
  }

  /**
   * `into` is a part of `from`'s value: a field, an element, what an optional holds; related to
   * none of `apart`, which are other parts of `from`.
   */
  readPart(into: NodeId, from: NodeId, apart?: ReadonlySet<NodeId>): void {
    this.addAlias(into, from);
    this.addWhole(into, from);
    this.#contained(into, from, apart);
  }

  /** `node` and everything it reaches or holds are handed to code the body doesn't see. */
  escape(node: NodeId): void {
    if (!this.#live.has(node)) {
      return;
    }
    for (const each of [node, ...this.reachedFrom(node), ...this.aliasesOf(node)]) {
      this.#escaped.add(each);
      this.#leaked.add(each);
    }
  }

  /** Marks `node` reachable from unseen code, and nothing else. */
  markEscaped(node: NodeId): void {
    if (this.#live.has(node)) {
      this.#escaped.add(node);
    }
  }
}
