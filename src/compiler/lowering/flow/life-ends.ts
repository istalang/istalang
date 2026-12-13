/**
 * Where a flow's holders let go at their last use (proposal 25B, rule 3; writer.ts): checker
 * surface/flow/liveness.ts `lifeEndsOf` says where each dies, a variable or a read holding its value
 * in a register of its own (checker surface/flow/held-reads.ts), and lowering lets go there, right
 * after an operation, or entering a block: on an edge into it, or past the exit of a block going to
 * it, which no successor lives on past (a branch's test, its last use). A copy out of it just
 * before then moves instead (`CodeWriter.letGoAtLastUse`).
 *
 * - **Not every variable:** not one in a cell, whose closures hold it too; one the frame borrows, a
 *   parameter or a capture, or a transient's (§7.1); nor a parameter of a flow written inline, a
 *   default's, which the entry holds on past it.
 * - **A held read** is a temporary no statement releases where it reads a variable at a name, the
 *   variable's register to the flow builder; one in the variable's own register, or borrowing, is
 *   no holder of its own. Letting it go at its last use rather than its statement's end is seen only
 *   by what writes copy, so only where its type reaches no disposable; one that may reach one lets
 *   go at the return.
 * - **One whose type may reach a disposable** lets go at its block's end (§16), handing its value
 *   over at its last use only where checker surface/flow/hand-overs.ts says, its copy into the
 *   receiver made a move; else nothing lets go of it there.
 */

import type { Register } from '../../../definition/operands.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { successorsOf } from '../../checker/surface/flow/flow-graph.ts';
import type { BlockId, FlowFunction, ValueId } from '../../checker/surface/flow/flow-ir.ts';
import { handsOverAt } from '../../checker/surface/flow/hand-overs.ts';
import type { ReadFacts } from '../../checker/surface/flow/held-reads.ts';
import { type LifeEnd, lifeEndsOf } from '../../checker/surface/flow/liveness.ts';
import { type FlowPosition, positionKey } from '../../checker/surface/flow/uses.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { FunctionContext } from '../context.ts';

/** What letting go at last uses reads of the flow being written (writer.ts). */
interface LastUseScope {
  /** Whether the flow is written inline, a default's, its parameters the entry's. */
  readonly inline: boolean;
  /** The context the block being written reads. */
  readonly context: () => FunctionContext;
  /** A variable's register where it has one already. */
  readonly registerOf: (variable: ValueId) => Register | undefined;
  /** A variable's type as the block being written reads it; undefined where none was recorded. */
  readonly typeOf: (variable: ValueId) => Type | undefined;
}

/** Lets go of a flow's holders at their last uses, as its blocks are written (the banner). */
export class LastUses {
  readonly #flow: FlowFunction;
  readonly #scope: LastUseScope;
  readonly #ends: LifeEnds;
  /** The held reads, the temporaries `lifeEndsOf` ends. */
  readonly #heldReads: ReadonlySet<ValueId>;

  constructor(flow: FlowFunction, facts: ReadFacts, scope: LastUseScope) {
    this.#flow = flow;
    this.#scope = scope;
    const ends = lifeEndsOf(flow, facts);
    this.#ends = lifeEndsBy(flow, ends);
    this.#heldReads = new Set(
      [...ends.keys()].filter((value) => flow.values[value]?.kind === 'temporary'),
    );
  }

  /** Lets go of the holders dead entering `block`, at its start. */
  entering(block: BlockId, span: AnchoredSpan): void {
    this.#letGo(this.#ends.entering.get(block), span);
  }

  /** Lets go of the holders dead after the operation at `at`, the variables it hands over aside. */
  after(at: FlowPosition, span: AnchoredSpan): void {
    this.#letGo(this.#ends.after.get(positionKey(at)), span, at);
  }

  /**
   * Whether `holder` lets go at its last use on every path that gave it a value, so its scope's or
   * statement's end lets go of nothing: one whose type reaches no disposable (the banner). Every
   * such path reaches one of its life's ends, its last use or a write nothing reads, before it
   * leaves its scope.
   */
  endsAtLastUse(holder: ValueId): boolean {
    const register = this.#scope.registerOf(holder);
    const type = this.#scope.typeOf(holder);
    return (
      register !== undefined &&
      type !== undefined &&
      this.#endsHere(holder, register) &&
      !this.#scope.context().checker.reachesDisposable(type)
    );
  }

  #letGo(holders: readonly ValueId[] | undefined, span: AnchoredSpan, at?: FlowPosition): void {
    const { code } = this.#scope.context();
    const ending = (holders ?? []).flatMap((holder) => {
      const register = this.#scope.registerOf(holder);
      if (register === undefined) {
        return [];
      }
      if (this.endsAtLastUse(holder)) {
        return [register];
      }
      if (
        at !== undefined &&
        !this.#heldReads.has(holder) &&
        this.#endsHere(holder, register) &&
        handsOverAt(this.#flow, holder, at)
      ) {
        code.movedAtLastUse(register);
      }
      return [];
    });
    if (ending.length > 0) {
      code.letGoAtLastUse(ending, span);
    }
  }

  /** Whether `holder`, in `register`, may let go before its scope's end at all (the banner). */
  #endsHere(holder: ValueId, register: Register): boolean {
    const value = this.#flow.values[holder];
    const { code, variables } = this.#scope.context();
    if (code.isBorrowed(register) || code.isTransient(register)) {
      return false;
    }
    if (value?.kind === 'temporary') {
      return this.#heldReads.has(holder) && !variables.isVariable(register);
    }
    return (
      value?.kind === 'variable' &&
      !value.inCell &&
      !(this.#scope.inline && this.#flow.parameters.includes(holder))
    );
  }
}

/**
 * Where a flow's variables die: after the operation at a position, by `positionKey`, and entering
 * a block, on an edge into it or past the exit of a block going to it.
 */
interface LifeEnds {
  readonly after: ReadonlyMap<string, readonly ValueId[]>;
  readonly entering: ReadonlyMap<BlockId, readonly ValueId[]>;
}

/** `ends` by where the code lets go: after an operation, or entering a block (`LifeEnds`). */
function lifeEndsBy(flow: FlowFunction, ends: ReadonlyMap<ValueId, readonly LifeEnd[]>): LifeEnds {
  const after = new Map<string, ValueId[]>();
  const entering = new Map<BlockId, Set<ValueId>>();
  for (const [variable, each] of ends) {
    for (const end of each) {
      const placed = placeOf(flow, end);
      if (placed.kind === 'after') {
        memo(after, placed.at, () => []).push(variable);
      } else {
        for (const block of placed.blocks) {
          memo(entering, block, () => new Set()).add(variable);
        }
      }
    }
  }
  return {
    after,
    entering: new Map([...entering].map(([block, variables]) => [block, [...variables]])),
  };
}

/**
 * Where the code lets go at `end`: after an operation, by `positionKey`; or entering blocks, the
 * one an edge goes to, or each a block goes to past its exit, which no successor lives on past.
 */
function placeOf(
  flow: FlowFunction,
  end: LifeEnd,
):
  | { readonly kind: 'after'; readonly at: string }
  | { readonly kind: 'entering'; readonly blocks: readonly BlockId[] } {
  if (end.kind === 'edge') {
    return { kind: 'entering', blocks: [end.to] };
  }
  const { operations, exit } =
    flow.blocks[end.at.block] ?? unreachable(`No block ${end.at.block}.`);
  return end.at.index < operations.length
    ? { kind: 'after', at: positionKey(end.at) }
    : { kind: 'entering', blocks: successorsOf(exit) };
}
