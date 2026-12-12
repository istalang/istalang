/**
 * A `&` parameter's value (§7.3): no object, but a cell and a path of steps into its value.
 *
 * - **A step** goes into a tuple's element, a struct's or variant's field, or an `Array`'s or a
 *   `Map`'s element by its key, which the node it steps from tells apart (steps.ts).
 * - **A lent reference** (proposal 25B, rule 7) reaches an element, a slot its container can move
 *   or remove, so it holds every container on its path, its `Lend` (lend.ts); a reference made from it
 *   checks the same lend. A missed write to a held container copies it, so the live path no longer
 *   reaches the node the lend holds, and the next access through it panics (../holders/lifetimes/lends.ts).
 */

import type { Value } from '../../../definition/values/values.ts';
import type { Cell } from './cell.ts';
import type { Lend } from './lend.ts';

/** A step into a value: a tuple's element, a struct's or variant's field, or a collection's element. */
export type Step =
  | { readonly kind: 'tuple'; readonly index: number }
  | { readonly kind: 'field'; readonly index: number }
  | { readonly kind: 'element'; readonly key: Value };

/** A `&` parameter's value: the place in `cell`'s value at `path`, checked by `lend` if lent. */
export class Reference {
  readonly cell: Cell;
  readonly path: readonly Step[];
  readonly lend: Lend | undefined;

  constructor(cell: Cell, path: readonly Step[], lend?: Lend) {
    this.cell = cell;
    this.path = path;
    this.lend = lend;
  }
}
