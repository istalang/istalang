/**
 * The call rule over code's modes (proposal 8, Rule 2), as the Definition's validation and the
 * runtime read it of entries: code calls simple code and code of its own kind. The checker judges
 * it over types, kind variables among them (compiler/checker/types/type/functions/code-kinds.ts).
 */

import type { CodeMode } from './well-known/marks.ts';

/** Whether code of mode `code` may call code of mode `callee`. */
export function mayCall(code: CodeMode, callee: CodeMode): boolean {
  return callee === 'simple' || callee === code;
}
