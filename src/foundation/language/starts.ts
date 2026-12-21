/**
 * What a host may start (§17.3): the one rule the compiler, the checker, lowering and the
 * Definition's validation read, each over what it knows of a function, its checked signature or
 * its entry. Whether its arguments and outcome can cross as JSON is the checker's codecs' to say.
 *
 * - A host starts a function with a body of its own, top-level or static (§6.2), taking every
 *   argument by value, since it can hand over no reference. A generic one it starts at an instance,
 *   every type parameter given an argument (§17.3), so the rule reads an instance's shape. `main`
 *   is moreover no generic function (syntax/declarations/function-roles.ts `isMain`).
 * - Live or simple code it starts as a run of its own, in memory. Ista code runs in an instance, so
 *   a host calls it into a context by key, as live code does (§17.1, §17.3); which of the two a start
 *   is, its mark says, stored with it (definition/tables/index.ts `start.runs`), since a plain
 *   `ista fn`'s entry is simple code as an unmarked one's is.
 * - `main` is one that is async and takes nothing, so a host starts it with nothing to give: live
 *   code, which opens what persists.
 */

/** What the rule reads of a function. */
export interface StartShape {
  /** False for an extern, which has no body to run. */
  readonly hasBody: boolean;
  readonly parameters: readonly { readonly reference: boolean }[];
  /** Whether its body may await, so its call gives a future. */
  readonly awaits: boolean;
  /** Whether it is ista code, which runs only in an instance. */
  readonly isIsta: boolean;
  /**
   * Whether it takes a context with a field no host gives: one `none` can't stand for (§6.1), a
   * host giving `none` for every field.
   */
  readonly usesContext: boolean;
}

/** Whether a host may start a function, or an instance of one, of `shape`. */
export function isStartable(shape: StartShape): boolean {
  return callable(shape) && !shape.usesContext;
}

/**
 * Whether a function of `shape` is the program's `main`, shaped as one: a `main` writing a
 * context is still `main`, which checking refuses its clause (§6.1), never another function.
 */
export function isMainShaped(shape: StartShape): boolean {
  return callable(shape) && !shape.isIsta && shape.awaits && shape.parameters.length === 0;
}

/** Whether a host can call a function of `shape` but for its context: a body, no `&` parameter. */
function callable(shape: StartShape): boolean {
  return shape.hasBody && shape.parameters.every(({ reference }) => !reference);
}
