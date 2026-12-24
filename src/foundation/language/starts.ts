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
 * - `main` is one that is async and takes nothing, or the program's arguments alone, texts a host
 *   gives it (`ista run x -- a b`): live code, which opens what persists.
 * - A host gives a start's context `none` for each field (§6.1), and `__caller` its own key, so a
 *   start may take only fields `none` stands for (`hostGives`): the checker solves the context of a
 *   function a host enters by it, and lowering starts no function needing more.
 */

import { callerParameter } from './well-known/index.ts';

/** What the rule reads of a function. */
export interface StartShape {
  /** False for an extern, which has no body to run. */
  readonly hasBody: boolean;
  readonly parameters: readonly { readonly reference: boolean }[];
  /** Whether its body may await, so its call gives a future. */
  readonly awaits: boolean;
  /** Whether it is ista code, which runs only in an instance. */
  readonly isIsta: boolean;
  /** Whether it takes a context with a field no host gives (`hostGives`). */
  readonly needsUngivenContext: boolean;
}

/** Whether a host may start a function, or an instance of one, of `shape`. */
export function isStartable(shape: StartShape): boolean {
  return callable(shape) && !shape.needsUngivenContext;
}

/** Whether a host gives a start's context field `field`, `fitsNone` saying what `none` fits. */
export function hostGives<Type>(
  field: { readonly name: string; readonly type: Type },
  fitsNone: (type: Type) => boolean,
): boolean {
  return field.name === callerParameter || fitsNone(field.type);
}

/** What the rule reads of a function that may be the program's `main`. */
export interface MainShape extends Omit<StartShape, 'needsUngivenContext' | 'parameters'> {
  readonly parameters: readonly {
    readonly reference: boolean;
    /** Whether it takes a program's arguments: an `Array<String>`, not collected from several. */
    readonly takesTexts: boolean;
  }[];
}

/**
 * Whether a function of `shape` is the program's `main`, shaped as one, whatever its context: a
 * `main` needing one is still `main`, which checking refuses the need (§6.1), never another one.
 */
export function isMainShaped(shape: MainShape): boolean {
  const [texts, ...others] = shape.parameters;
  const takesNoMore = others.length === 0 && texts?.takesTexts !== false;
  return callable(shape) && !shape.isIsta && shape.awaits && takesNoMore;
}

/** Whether a host can call a function of `shape` but for its context: a body, no `&` parameter. */
function callable(shape: Omit<StartShape, 'needsUngivenContext'>): boolean {
  return shape.hasBody && shape.parameters.every(({ reference }) => !reference);
}
