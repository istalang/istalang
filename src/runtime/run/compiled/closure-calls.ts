/**
 * The calls compiled code makes through a function value of a few arguments, most of a program's
 * closure calls (codegen/calling-convention.ts `directCallArities`): the value's entry runs at once
 * where it is a plain function taking exactly that many (its arity, as the code states it), with no array of
 * arguments, else as `Run.callValue` calls it (an async entry's start, an extern, defaults left
 * out, or an entry owning a parameter, whose arguments the run holds or lets go of around the
 * call: run tables' `owns`). One helper per count, as each spares the array only by taking its
 * arguments as its own.
 */

import { directCallArities } from '../../../codegen/calling-convention.ts';
import { frameOf, ownedParametersOf } from '../../../definition/tables/run-tables.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Run } from '../run.ts';

type Plain = (...given: unknown[]) => unknown;

export class ClosureCalls {
  readonly #run: Pick<Run, 'entries' | 'directArities' | 'callValue' | 'tables' | 'executions'>;

  /** Over `run`'s entries and their arities, which it reads as it calls, once the run has them. */
  constructor(run: Pick<Run, 'entries' | 'directArities' | 'callValue' | 'tables' | 'executions'>) {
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

  /** Runs the entry of `callee`, a function value, with `passed`, as its kind is run. */
  called(callee: Value, passed: readonly Value[]): unknown {
    const { entries, directArities, tables, executions } = this.#run;
    const index = (callee as { readonly function: number }).function;
    const run = entries[index] as Plain;
    const arity = directArities[index] ?? -1;
    if (arity === passed.length) {
      return run(...passed, callee);
    }
    if (frameOf(tables, index) !== undefined) {
      return executions.start(index, passed, callee);
    }
    if (tables.functions[index]?.kind !== 'code') {
      return run(...passed);
    }
    // Invariant: a code entry off frames has a plain arity, never -1 (codegen/calling-convention.ts
    // `plainArityOf`). Parameters a call leaves out are passed absent; its prologue computes them.
    return run(...passed, ...Array.from({ length: arity - passed.length }), callee);
  }

  /**
   * The entry of `callee`, a function value, where it is a plain function taking `count`, owning no
   * parameter.
   */
  #directOf(callee: Value, count: number): Plain | undefined {
    const index = (callee as { readonly function: number }).function;
    return this.#run.directArities[index] === count &&
      ownedParametersOf(this.#run.tables, index).length === 0
      ? (this.#run.entries[index] as Plain)
      : undefined;
  }
}
