/** A `&` parameter's value (§7.3): no object, but a cell and a path of steps into its value. */

import type { Value } from '../../../definition/values/values.ts';
import type { Cell } from './cell.ts';

/** A `&` parameter's value: the place in `cell`'s value at `path`. */
export class Reference {
  readonly cell: Cell;
  readonly path: readonly Step[];

  constructor(cell: Cell, path: readonly Step[]) {
    this.cell = cell;
    this.path = path;
  }
}

/** A step into a value: a tuple's element, or a struct's or variant's field, at `index`. */
export type Step =
  | { readonly kind: 'tuple'; readonly index: number }
  | { readonly kind: 'field'; readonly index: number };

/** The list of parts of `node` that `step` goes into: a tuple's elements, or the fields. */
export function partsAlong(node: Value, step: Step): Value[] {
  const composite = node as { elements?: Value[]; fields?: Value[] };
  return (step.kind === 'tuple' ? composite.elements : composite.fields) ?? [];
}
