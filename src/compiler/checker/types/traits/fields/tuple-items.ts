/**
 * The items of the tuple a value is laid out as (proposal 21, Rule 6; §4.5): a tuple's own, a
 * difference's left side's, and a meet's those of its parts laid out as tuples, met, so `x.0` on a
 * `(Int, Int) & T` is an `Int`; with whether an item may be written (writes.ts). One answer for a
 * `t.0` read, a destructuring's flow and what tools list.
 */

import type { PartWrite } from '../../../surface/checked-field.ts';
import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { meetOfAll } from '../../algebra/index.ts';
import type { TupleType, Type } from '../../type/index.ts';
import { askLaidOut } from '../../type/value-guarantees.ts';
import { itemWriteOf } from './writes.ts';

/** The items a value of a type has as a tuple, and whether each may be written. */
export interface TupleItems {
  readonly items: readonly Type[];
  readonly write: PartWrite;
}

/**
 * The items of the tuple a value of `type` is laid out as at its outer level (the banner); a part of
 * no tuple form, a type parameter, tells nothing. Undefined where none is a tuple.
 */
export function tupleItemsOf(type: Type, rules: AlgebraRules): TupleItems | undefined {
  const tuples = askLaidOut(
    type,
    (part): readonly TupleType[] => (part.kind === 'tuple' ? [part] : []),
    (answers) => answers.flat(),
  );
  const met = tuples.length === 0 ? undefined : meetOfAll(tuples, rules);
  return met?.kind === 'tuple' ? { items: met.elements, write: itemWriteOf(type) } : undefined;
}
