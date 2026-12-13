/**
 * Where a flow's holders let go at their last use (proposal 25B, rule 3; writer.ts): checker
 * surface/flow/liveness.ts `lifeEndsOf` says where each dies, a variable or a read holding its
 * value in a register of its own (checker surface/flow/held-reads.ts), and lowering lets go there,
 * right after an operation, or entering a block: on an edge into it, or past the exit of a block
 * going to it, which no successor lives on past (a branch's test, its last use). A copy out of it
 * just before then moves instead (`CodeWriter.letGoAtLastUse`).
 *
 * - **Which holders let go early** at all is checker surface/flow/holder-kinds.ts's answer, the
 *   checker's too: a variable the flow owns and a held read; the frame says which parameters it
 *   owns (one in a register of its own), none of a flow written inline. Only a held read in the
 *   variable's own register, or a borrowed one, is lowering's to rule out.
 * - **A held read** letting go at its last use rather than its statement's end is seen only by
 *   what writes copy, so it does only where its type reaches no disposable; one that may reach one lets go where its
 *   construct releases it (§16), a read of a variable at a name too, which a release lists apart
 *   (`endsAtRelease`, checker surface/flow/releases.ts).
 * - **One whose type may reach a disposable** lets go at its block's end (§16), or where checker
 *   surface/flow/hand-overs.ts says its last use hands its whole value over, as the checker reads
 *   it; a move there where the code just written copies out of it.
 */

import type { Register } from '../../../definition/operands.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { successorsOf } from '../../checker/surface/flow/flow-graph.ts';
import type { BlockId, FlowFunction, ValueId } from '../../checker/surface/flow/flow-ir.ts';
import { handsOverAt, type ParametersOf } from '../../checker/surface/flow/hand-overs.ts';
import type { ReadFacts } from '../../checker/surface/flow/held-reads.ts';
import { type FlowOwnership, holderKindOf } from '../../checker/surface/flow/holder-kinds.ts';
import { type LifeEnd, lifeEndsOf } from '../../checker/surface/flow/liveness.ts';
import { namedReadEndsOf } from '../../checker/surface/flow/releases.ts';
import { type FlowPosition, positionKey } from '../../checker/surface/flow/uses.ts';
import { noSubstitution } from '../../checker/types/parts/substitution.ts';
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
  /** Whether the read into `value` holds what it reads (checker surface/flow/held-reads.ts). */
  readonly holds: (value: ValueId) => boolean;
}

/** Lets go of a flow's holders at their last uses, as its blocks are written (the banner). */
export class LastUses {
  readonly #flow: FlowFunction;
  readonly #scope: LastUseScope;
  readonly #ends: LifeEnds;
  /** The reads of variables at a name that let go where a release lists them (`endsAtRelease`). */
  #releasedReads: ReadonlyMap<ValueId, unknown> | undefined;

  constructor(flow: FlowFunction, facts: ReadFacts, scope: LastUseScope) {
    this.#flow = flow;
    this.#scope = scope;
    this.#ends = lifeEndsBy(flow, lifeEndsOf(flow, facts));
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

  /**
   * Whether `read`, a read of a variable at a name, lets go where its construct releases it: held
   * in a register of its own, its type reaching a disposable (the banner).
   */
  endsAtRelease(read: ValueId): boolean {
    const register = this.#scope.registerOf(read);
    this.#releasedReads ??= namedReadEndsOf(this.#flow, (value) => {
      const type = this.#scope.typeOf(value);
      return type === undefined || this.#scope.context().checker.reachesDisposable(type);
    });
    return (
      register !== undefined && this.#endsHere(read, register) && this.#releasedReads.has(read)
    );
  }

  /** How a called function takes its parameters: by its words, the same in every instance. */
  readonly #declaredParameters: ParametersOf = (declaration) =>
    this.#scope.context().tables.declared.parametersOf(declaration, noSubstitution);

  #letGo(holders: readonly ValueId[] | undefined, span: AnchoredSpan, at?: FlowPosition): void {
    const ending = (holders ?? []).flatMap((holder) => {
      const register = this.#scope.registerOf(holder);
      if (register === undefined) {
        return [];
      }
      const handsOver =
        at !== undefined &&
        this.#endsHere(holder, register) &&
        handsOverAt(this.#flow, { variable: holder, at }, this.#declaredParameters);
      return this.endsAtLastUse(holder) || handsOver ? [register] : [];
    });
    if (ending.length > 0) {
      this.#scope.context().code.letGoAtLastUse(ending, span);
    }
  }

  /**
   * Whether `holder`, in `register`, may let go before its scope's end at all: as checker
   * surface/flow/holder-kinds.ts says, and for a held read, in a register of its own.
   */
  #endsHere(holder: ValueId, register: Register): boolean {
    const kind = holderKindOf(this.#flow, holder, this.#ownership);
    const { code, variables } = this.#scope.context();
    return (
      kind === 'variable' ||
      (kind === 'heldRead' && !(code.isBorrowed(register) || variables.isVariable(register)))
    );
  }

  /**
   * What the flow owns: a parameter the frame holds in a register of its own (its words, as the
   * frame reads them), none of a flow written inline, whose entry holds its parameters.
   */
  readonly #ownership: FlowOwnership = {
    ownsParameter: (index) => {
      const parameter = this.#flow.parameters[index];
      const register = parameter === undefined ? undefined : this.#scope.registerOf(parameter);
      return (
        !this.#scope.inline &&
        register !== undefined &&
        !this.#scope.context().code.isBorrowed(register)
      );
    },
    holds: (read) => this.#scope.holds(read),
  };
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
