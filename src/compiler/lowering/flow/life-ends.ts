/**
 * Where a flow's variables let go at their last use (proposal 25B, rule 3; writer.ts): checker
 * surface/flow/liveness.ts `lifeEndsOf` says where each dies, and lowering lets go there, right
 * after an operation, or entering a block: on an edge into it, or past the exit of a block going to
 * it, which no successor lives on past (a branch's test, its last use). A copy out of it just
 * before then moves instead (`CodeWriter.letGoAtLastUse`).
 *
 * - **Not every variable:** not one in a cell, whose closures hold it too; one the frame borrows, a
 *   parameter or a capture, or a transient's (§7.1); nor a parameter of a flow written inline, a
 *   default's, which the entry holds on past it.
 * - **One whose type may reach a disposable** lets go at its block's end (§16), as its guards rely
 *   on; at its last use, it hands its value over only to a receiver let go of no earlier (rule 3's
 *   table): the value written next into the variable itself (`x = g(x)` through a `mut` parameter,
 *   `s = Wrap{inner: s}`), what its flow returns (`return g(x)`), or a variable its block lets go of
 *   with it, or the function's own block (`let b = a`), its copy into that receiver made a move;
 *   else nothing lets go of it there.
 */

import type { Register } from '../../../definition/operands.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { successorsOf } from '../../checker/surface/flow/flow-graph.ts';
import type {
  BlockId,
  FlowFunction,
  Operation,
  ValueId,
} from '../../checker/surface/flow/flow-ir.ts';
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

/** Lets go of a flow's variables at their last uses, as its blocks are written (the banner). */
export class LastUses {
  readonly #flow: FlowFunction;
  readonly #scope: LastUseScope;
  readonly #ends: LifeEnds;
  readonly #releases = new Map<ValueId, ReadonlySet<Operation>>();

  constructor(flow: FlowFunction, facts: ReadFacts, scope: LastUseScope) {
    this.#flow = flow;
    this.#scope = scope;
    this.#ends = lifeEndsBy(flow, lifeEndsOf(flow, facts));
  }

  /** Lets go of the variables dead entering `block`, at its start. */
  entering(block: BlockId, span: AnchoredSpan): void {
    this.#letGo(this.#ends.entering.get(block), span);
  }

  /** Lets go of the variables dead after the operation at `at`, those it hands over aside. */
  after(at: FlowPosition, span: AnchoredSpan): void {
    this.#letGo(this.#ends.after.get(positionKey(at)), span, at);
  }

  /**
   * Whether `variable` lets go at its last use on every path that gave it a value, so its scope's
   * end lets go of nothing: one whose type reaches no disposable (the banner). Every such path
   * reaches one of its life's ends, its last use or a write nothing reads, before it leaves its
   * scope.
   */
  endsAtLastUse(variable: ValueId): boolean {
    const register = this.#scope.registerOf(variable);
    const type = this.#scope.typeOf(variable);
    return (
      register !== undefined &&
      type !== undefined &&
      this.#endsHere(variable, register) &&
      !this.#scope.context().checker.reachesDisposable(type)
    );
  }

  #letGo(variables: readonly ValueId[] | undefined, span: AnchoredSpan, at?: FlowPosition): void {
    const { code } = this.#scope.context();
    const ending = (variables ?? []).flatMap((variable) => {
      const register = this.#scope.registerOf(variable);
      if (register === undefined) {
        return [];
      }
      if (this.endsAtLastUse(variable)) {
        return [register];
      }
      if (at !== undefined && this.#endsHere(variable, register) && this.#handsOver(variable, at)) {
        code.movedAtLastUse(register);
      }
      return [];
    });
    if (ending.length > 0) {
      code.letGoAtLastUse(ending, span);
    }
  }

  /** Whether `variable`, in `register`, may let go before its scope's end at all (the banner). */
  #endsHere(variable: ValueId, register: Register): boolean {
    const value = this.#flow.values[variable];
    const { code } = this.#scope.context();
    return (
      value?.kind === 'variable' &&
      !value.inCell &&
      !(this.#scope.inline && this.#flow.parameters.includes(variable)) &&
      !code.isBorrowed(register) &&
      !code.isTransient(register)
    );
  }

  /**
   * Whether `variable`, dead past the operation at `at`, hands its value over there to a receiver
   * let go of no earlier than its block's end (the banner).
   */
  #handsOver(variable: ValueId, at: FlowPosition): boolean {
    const { operations, exit } =
      this.#flow.blocks[at.block] ?? unreachable(`No block ${at.block}.`);
    const operation = operations[at.index];
    if (operation === undefined || !('into' in operation)) {
      return false;
    }
    const { into } = operation;
    const rest = operations.slice(at.index + 1);
    const [next] = rest;
    if (next?.op === 'copy' && next.from === into && next.into === variable) {
      return true;
    }
    if (rest.every((each) => each.op === 'release')) {
      return exit.kind === 'return' && exit.value === into;
    }
    return (
      operation.op === 'copy' &&
      this.#flow.values[into]?.kind === 'variable' &&
      this.#releasedNoEarlier(into, variable)
    );
  }

  /**
   * Whether `receiver` is let go of no earlier than `variable`: where its block's end lets go of
   * both, or `receiver` is the function's own block's, which its return lets go of (checker
   * rules/flow/build/builder/scopes.ts).
   */
  #releasedNoEarlier(receiver: ValueId, variable: ValueId): boolean {
    const releasing = this.#endsReleasing(receiver);
    const others = this.#endsReleasing(variable);
    return (
      releasing.size === 0 ||
      (releasing.size === others.size && [...releasing].every((each) => others.has(each)))
    );
  }

  /** The block ends letting go of `variable`: on each path out of its block. */
  #endsReleasing(variable: ValueId): ReadonlySet<Operation> {
    return memo(this.#releases, variable, () => {
      const releasing = this.#flow.blocks.flatMap(({ operations }) =>
        operations.filter(
          (each) =>
            each.op === 'release' && each.reason === 'end' && each.values.includes(variable),
        ),
      );
      return new Set(releasing);
    });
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
