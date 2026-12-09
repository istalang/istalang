/**
 * The transients' cells code running in one execution sees (§7.1; executions/transients.ts): the
 * shares of each transient, by its function's instance and register, innermost last, starting
 * from what its execution kept.
 */

import type { Register } from '../../../definition/operands.ts';
import type { DictionaryId, FunctionId } from '../../../definition/table-ids.ts';
import type { Cell } from './cell.ts';

/**
 * A transient: the register of an instance of a function holding its cell, the instance its entry
 * and, where the entry is shared, its dictionary, so each instance has its own (§7.1).
 */
export interface Transient {
  readonly function: FunctionId;
  readonly dictionary?: DictionaryId | undefined;
  readonly register: Register;
}

/** A transient's cell an execution keeps, visible where it started. */
interface KeptTransient extends Transient {
  readonly cell: Cell;
}

/** The shares of one transient: the cells of the calls sharing it, innermost last. */
interface Shares extends Transient {
  readonly cells: Cell[];
}

/** The transients' cells code running in one execution sees. */
export class TransientScope {
  /** The cells visible where its execution started, which it holds until it ends. */
  readonly kept: readonly KeptTransient[];
  readonly #shares = new Map<string, Shares>();

  constructor(kept: readonly KeptTransient[] = []) {
    this.kept = kept;
    for (const { cell, ...transient } of kept) {
      this.share(transient, cell);
    }
  }

  /** The cell of `transient` that the innermost call sharing it shares. */
  visible(transient: Transient): Cell | undefined {
    return this.#shares.get(keyOf(transient))?.cells.at(-1);
  }

  /** `cell`, shared by one more call, the innermost. */
  share(transient: Transient, cell: Cell): void {
    const key = keyOf(transient);
    const shares = this.#shares.get(key);
    if (shares === undefined) {
      this.#shares.set(key, { ...transient, cells: [cell] });
    } else {
      shares.cells.push(cell);
    }
  }

  /** Takes back the innermost call's share of `cell`; whether it shared it. */
  unshare(transient: Transient, cell: Cell): boolean {
    const key = keyOf(transient);
    const shares = this.#shares.get(key);
    if (shares?.cells.at(-1) !== cell) {
      return false;
    }
    shares.cells.pop();
    if (shares.cells.length === 0) {
      this.#shares.delete(key);
    }
    return true;
  }

  /** The visible cell of every transient: what an execution started here keeps. */
  visibleCells(): KeptTransient[] {
    return [...this.#shares.values()].map(({ cells, ...transient }) => ({
      ...transient,
      cell: cells.at(-1) as Cell,
    }));
  }

  /** The counted cells it still holds, kept or shared, which its execution lets go of as it ends. */
  held(): Cell[] {
    return [...this.#shares.values()].flatMap(({ cells }) => cells.filter(isCounted));
  }
}

function keyOf({ function: function_, dictionary, register }: Transient): string {
  return `${function_}:${dictionary ?? ''}:${register}`;
}

function isCounted(cell: Cell): boolean {
  return cell.counted;
}
