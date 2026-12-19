/**
 * The constraint scopes open in a body (body-scopes.ts): the current one, if any, and those made not
 * current around it, innermost last. A scope is entered for a check and left after it on every path,
 * a throw included, so the stack is always the nesting of the checks running.
 */

import type { ConstraintScope } from './constraint-scope/index.ts';

export class ScopeStack {
  #current: ConstraintScope | undefined;
  readonly #around: ConstraintScope[] = [];

  /** The scope expressions join now; undefined while a boundary or statement suspends them. */
  get current(): ConstraintScope | undefined {
    return this.#current;
  }

  /** The scopes open, the current one first, then those around it, innermost first. */
  open(): readonly ConstraintScope[] {
    const current = this.#current === undefined ? [] : [this.#current];
    return [...current, ...this.#around.toReversed()];
  }

  /**
   * The open scope whose system owns every variable open in the body now, the open locals' and
   * every outer scope's: the innermost one with a system, which borrowed from the one before it
   * (constraint-scope/index.ts); undefined where none has one, the open locals then owning theirs.
   */
  live(): ConstraintScope | undefined {
    return this.open().find((scope) => scope.lending !== undefined);
  }

  /** Whether the live scope (`live`) was opened inside `scope`, which is open around it. */
  livesInside(scope: ConstraintScope): boolean {
    const open = this.open();
    const live = this.live();
    return live !== undefined && open.includes(scope) && open.indexOf(live) < open.indexOf(scope);
  }

  /**
   * Runs `check` with `scope` current, the outer one around it, then `after` on every path; the
   * outer one current again.
   */
  inside<Result>(
    scope: ConstraintScope | undefined,
    check: () => Result,
    after: () => void = () => undefined,
  ): Result {
    const outer = this.#current;
    if (outer !== undefined) {
      this.#around.push(outer);
    }
    this.#current = scope;
    try {
      return check();
    } finally {
      try {
        after();
      } finally {
        this.#current = outer;
        if (outer !== undefined) {
          this.#around.pop();
        }
      }
    }
  }
}
