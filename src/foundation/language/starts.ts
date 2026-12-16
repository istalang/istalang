/**
 * What a host may start (§17.3): the one rule the compiler, the checker, lowering and the
 * Definition's validation read, each over what it knows of a function, its checked signature or
 * its entry. Whether its arguments and outcome can cross as JSON is the checker's codecs' to say.
 *
 * - A host starts a function with a body of its own, top-level or static (§6.2), taking every
 *   argument by value, since it can hand over no reference. A generic one it starts at an instance,
 *   every type parameter given an argument (§17.3), so the rule reads an instance's shape; whether
 *   a declaration is generic matters only to `main`, which no host names an instance of.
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
  /** Whether its declaration has type parameters: its instance's shape is a start's all the same. */
  readonly isGeneric: boolean;
  readonly parameters: readonly { readonly reference: boolean }[];
  /** Whether its body may await, so its call gives a future. */
  readonly awaits: boolean;
  /** Whether it is ista code, which runs only in an instance. */
  readonly isIsta: boolean;
}

/** Whether a host may start a function, or an instance of one, of `shape`. */
export function isStartable(shape: Omit<StartShape, 'isGeneric'>): boolean {
  return shape.hasBody && shape.parameters.every(({ reference }) => !reference);
}

/** Whether a function of `shape` may be the program's `main`. */
export function isMainShaped(shape: StartShape): boolean {
  return (
    isStartable(shape) &&
    !shape.isGeneric &&
    !shape.isIsta &&
    shape.awaits &&
    shape.parameters.length === 0
  );
}
