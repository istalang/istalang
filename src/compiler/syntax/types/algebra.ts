/**
 * Union, meet and difference type nodes. The tree keeps the members as written: what nested or
 * repeated members normalize to is the checker's business.
 */

import type { NodeOf } from '../tree/node.ts';
import type { TypeNode } from './index.ts';

/** `A | B`: a value of one of its members, each as written; `|` binds loosest (§4.2). */
export interface UnionType extends NodeOf<'UnionType'> {
  readonly members: readonly TypeNode[];
}

/** `A & B`: the values of every part, each as written; `&` binds tighter than `|` (§4.2). */
export interface MeetType extends NodeOf<'MeetType'> {
  readonly parts: readonly TypeNode[];
}

/**
 * `A - P`: the values of `of` that aren't of `minus`; `-` binds tighter than `&` and groups to the
 * left, so `A - B - C` is `(A - B) - C` (§4.2).
 */
export interface DifferenceType extends NodeOf<'DifferenceType'> {
  readonly of: TypeNode;
  readonly minus: TypeNode;
}
