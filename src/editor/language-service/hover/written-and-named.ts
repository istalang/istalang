/**
 * What hover shows of a type: as written and, where a spelling stands for another type, what that
 * names, so a spelling never hides what it stands for (§4.6).
 */

import { typeText } from '../../../compiler/checker/types/text/type-text.ts';
import { namedSpelling } from '../../../compiler/checker/types/type/alias-uses.ts';
import type { Type } from '../../../compiler/checker/types/type/index.ts';

/**
 * `type` as written and, when it was written through an alias, an associated type or a struct's
 * keys, what that names, `keyof(Settings) = "region" | "retries"`: what a tool shows of a type, so
 * a spelling never hides what it stands for (§4.6). A spelling naming only itself, an unreduced
 * one, shows once.
 */
export function writtenAndNamedText(type: Type): string {
  const written = typeText(type);
  if (namedSpelling(type) === undefined) {
    return written;
  }
  const named = typeText({ ...type, alias: undefined });
  return named === written ? written : `${written} = ${named}`;
}
