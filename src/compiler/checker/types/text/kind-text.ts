/**
 * How a message names a kind (proposal 8): a concrete kind by the word code writes for it, `live`,
 * `ista` or `simple`, and a kind variable, or a union of kinds, as any type reads (type-text.ts).
 */

import { concreteModeOf } from '../type/functions/code-kinds.ts';
import type { Type } from '../type/index.ts';
import { typeText } from './type-text.ts';

/** How a message names `kind` (the banner). */
export function kindText(kind: Type): string {
  return concreteModeOf(kind) ?? typeText(kind);
}
