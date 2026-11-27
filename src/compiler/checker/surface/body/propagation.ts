/**
 * What a postfix `?` does (§12): the early exit return checking and the body's flow share, or none.
 * An instantiation substitutes the Err payload type and preserves the chosen exit.
 */

import type { Type } from '../../types/type/index.ts';

export type PropagationExit =
  | { readonly kind: 'none' }
  | { readonly kind: 'err'; readonly error: Type };

/**
 * What a postfix `?` does, as checking decided it: leave by its exit, or, on a value never none nor
 * a Result, give that value as it is (`present`, warned of: proposal 19, Rule 4).
 */
export type Propagation = PropagationExit | { readonly kind: 'present' };

/** The same exit after local inference or generic instantiation has resolved its payload. */
export function mappedExit(exit: PropagationExit, resolve: (type: Type) => Type): PropagationExit {
  return exit.kind === 'err' ? { kind: 'err', error: resolve(exit.error) } : exit;
}

/** `mappedExit` of a propagation that exits; a present value has no payload to resolve. */
export function mappedPropagation(
  propagation: Propagation,
  resolve: (type: Type) => Type,
): Propagation {
  return propagation.kind === 'present' ? propagation : mappedExit(propagation, resolve);
}
