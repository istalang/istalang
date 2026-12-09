/**
 * The calls compiled code makes through a function value of a few arguments, most of a program's
 * closure calls (codegen/calling-convention.ts `directCallArities`): the value's entry runs at once
 * where it is a plain function (no frame) taking exactly that many, with no array of
 * arguments, else as `Run.callValue` calls it (an async entry's start, an extern, defaults left
 * out). One helper per count, as each spares the array only by taking its arguments as its own.
 */

import { directCallArities } from '../../../codegen/calling-convention.ts';
import type { RunFunction } from '../../../definition/tables/run-tables.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Run } from '../run.ts';

type Plain = (...given: unknown[]) => unknown;

/**
 * For each of `functions`, the number of parameters it takes where it is a plain function, its
 * compiled entry's own (`entries`), which a call passing exactly that many runs at once; else -1.
 * A plain entry declares its parameters, then its closure (`f<i>(...parameters, closure)`,
 * codegen/calling-convention.ts), so no table states its arity.
 */
export function directAritiesOf(
  functions: readonly RunFunction[],
  entries: readonly ((...parameters: never[]) => unknown)[],
): Int16Array {
  return Int16Array.from(functions, (entry, index) =>
    entry.kind === 'code' && entry.frame === undefined
      ? (entries[index] ?? unreachable(`No entry ${String(index)}.`)).length - 1
      : -1,
  );
}

export class ClosureCalls {
  readonly #run: Pick<Run, 'entries' | 'directArities' | 'callValue'>;

  /** Over `run`'s entries and their arities, which it reads as it calls, once the run has them. */
  constructor(run: Pick<Run, 'entries' | 'directArities' | 'callValue'>) {
    this.#run = run;
  }

  readonly callValue0 = (callee: Value): unknown => {
    const direct = this.#directOf(callee, 0);
    return direct === undefined ? this.#run.callValue(callee, []) : direct(callee);
  };

  readonly callValue1 = (callee: Value, a: Value): unknown => {
    const direct = this.#directOf(callee, 1);
    return direct === undefined ? this.#run.callValue(callee, [a]) : direct(a, callee);
  };

  readonly callValue2 = (callee: Value, a: Value, b: Value): unknown => {
    const direct = this.#directOf(callee, 2);
    return direct === undefined ? this.#run.callValue(callee, [a, b]) : direct(a, b, callee);
  };

  // The last helper takes the most: `directCallArities`.
  readonly callValue3 = (callee: Value, a: Value, b: Value, c: Value): unknown => {
    const direct = this.#directOf(callee, directCallArities);
    return direct === undefined ? this.#run.callValue(callee, [a, b, c]) : direct(a, b, c, callee);
  };

  /** The entry of `callee`, a function value, where it is a plain function taking `count`. */
  #directOf(callee: Value, count: number): Plain | undefined {
    const index = (callee as { readonly function: number }).function;
    return this.#run.directArities[index] === count
      ? (this.#run.entries[index] as Plain)
      : undefined;
  }
}
