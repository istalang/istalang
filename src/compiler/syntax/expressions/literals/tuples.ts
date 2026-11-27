/**
 * Tuple nodes and their elements (§4.5).
 */

import type { NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';

/** `(a, b)`, `(a,)`, and `()` for unit. */
export interface Tuple extends NodeOf<'Tuple'> {
  readonly elements: readonly Expression[];
}

/**
 * `t.0`: an element of a tuple, by its position (§4.5). `t.0.1` is two of them, though the
 * scanner reads `0.1` as one float.
 */
export interface TupleElement extends NodeOf<'TupleElement'> {
  readonly target: Expression;
  readonly isOptional: boolean;
  readonly element: number;
}
