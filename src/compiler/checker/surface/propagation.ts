/**
 * The early exit selected for a postfix `?` (§12), shared by return checking and the body's flow.
 * An instantiation substitutes the Err payload type and preserves the chosen exit.
 */

import type { Type } from '../types/type/index.ts';

export type PropagationExit =
  | { readonly kind: 'none' }
  | { readonly kind: 'err'; readonly error: Type };

/** The same exit after local inference or generic instantiation has resolved its payload. */
export function mappedExit(exit: PropagationExit, resolve: (type: Type) => Type): PropagationExit {
  return exit.kind === 'err' ? { kind: 'err', error: resolve(exit.error) } : exit;
}
