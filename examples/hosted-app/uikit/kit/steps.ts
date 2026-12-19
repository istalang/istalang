/**
 * A drawn `Int` picking one step of a fixed scale (a heading's level, a grid's columns, a text's
 * lines): the 1-based step it names, the first for anything below 1 and the last for anything past
 * the scale, since a view may give any `Int` and the renderer draws whatever it is given.
 */

import { clamp } from '../values/clamp.ts';

/** The step of `steps` that `n` names, 1-based, clamped to the scale. */
export const stepOf = <T>(steps: readonly [T, ...T[]], n: bigint): T =>
  steps[clamp(Number(n), 1, steps.length) - 1] as T;
