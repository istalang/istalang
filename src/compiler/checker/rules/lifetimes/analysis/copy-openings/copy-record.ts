/**
 * The copy demands' record of a body's recording run: each opening, where it was made, what
 * opened it (the operation, code run unseen, or a disposal with what it lets go of) and the node's
 * holders there. Noting decides what opens (index.ts); this file only keeps what was noted until
 * the run says where.
 */

import type { FlowBlock, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { Summary } from '../../summaries/summary.ts';
import type { ClonePartner, CopyHolder } from './holders.ts';

/** An opening as noted, before the run says where it was made. */
type NotedOpening = Omit<OpeningBase, 'at'> & OpenedBy;

/** Where an opening is made: at an operation, or at a returning block's exit. */
export type OpeningAt =
  | { readonly kind: 'operation'; readonly operation: Operation }
  | { readonly kind: 'exit'; readonly block: FlowBlock };

/**
 * What opens: the operation itself, code it runs that nobody sees, or a disposal, with what it lets
 * go of (the banner).
 */
export type OpenedBy =
  | { readonly by: 'operation' | 'unseen' }
  | { readonly by: 'disposal'; readonly letGo: readonly LetGo[] };

/**
 * What a body's recording run notes for the copy demands: the openings each operation, and each
 * returning exit, made, which the run (../index.ts), knowing where, settles once it has run.
 */
/**
 * What a call of a function value runs, where the body knows it (`FlowState.callees`): what calling
 * it does, and the values a closure it made captured, in its captures' order; none for a function
 * named as a value.
 */
export interface KnownValueCall {
  readonly summary: Summary;
  readonly captured: readonly ValueId[];
}

export class CopyRecord {
  readonly openings: CopyOpening[] = [];
  /** By call of a function value, what it runs; absent where the body can't tell. */
  readonly valueCalls = new Map<Operation, KnownValueCall>();
  readonly #noted: NotedOpening[] = [];

  /** Notes an opening of the operation or exit running. */
  note(opening: NotedOpening): void {
    this.#noted.push(opening);
  }

  /** Records what was noted as `operation`'s openings. */
  ran(operation: Operation): void {
    this.#settle({ kind: 'operation', operation });
  }

  /** Records what was noted as the openings of `block`'s returning exit. */
  exited(block: FlowBlock): void {
    this.#settle({ kind: 'exit', block });
  }

  #settle(at: OpeningAt): void {
    this.openings.push(...this.#noted.map((noted) => ({ ...noted, at })));
    this.#noted.length = 0;
  }
}

/** A node opened where `at` says, with its holders there. */
export interface OpeningBase {
  readonly at: OpeningAt;
  readonly opener: CopyHolder;
  /**
   * Whether the node opened is its opener's own: the value, or a part inside it; not an item of an
   * unbounded node it holds, a node of its own.
   */
  readonly own: boolean;
  readonly holders: readonly CopyHolder[];
  /** The holders sharing it through `clone`s alone (the banner), none of `holders`. */
  readonly partners: readonly ClonePartner[];
}

/** A node opened, by what `by` says (`OpenedBy`). */
export type CopyOpening = OpeningBase & OpenedBy;

/**
 * A node a disposal may let go of, with the other holders of it there, found as an opening's are: a
 * value of the flow, or the old value of a place a write replaces.
 */
export type LetGo =
  | { readonly kind: 'value'; readonly value: ValueId; readonly holders: readonly CopyHolder[] }
  | { readonly kind: 'replaced'; readonly holders: readonly CopyHolder[] };
