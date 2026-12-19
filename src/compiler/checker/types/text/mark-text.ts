/**
 * How a message names a mark (proposal 8): a concrete mark by the word code writes for it, `live`,
 * `ista` or `simple`, and a mark variable, or a union of kinds, as any type reads (type-text.ts).
 */

import { concreteModeOf } from '../type/functions/code-marks.ts';
import type { Type } from '../type/index.ts';
import { typeText } from './type-text.ts';

/** How a message names `mark` (the banner). */
export function markText(mark: Type): string {
  return concreteModeOf(mark) ?? typeText(mark);
}
