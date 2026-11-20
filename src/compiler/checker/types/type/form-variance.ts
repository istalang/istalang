/**
 * How the structural forms relate their values at each position (proposal 21, Rule 1, §6.4): the
 * one home of variance for tuples, shapes and function types, as a declaration's own variance is
 * its fixpoint's (../variance/variance.ts).
 *
 * - A tuple's items and a shape's fields are covariant: a tuple of `Int`s is a tuple of `Int?`s.
 * - A function type's parameters, its pack among them, are contravariant and its result covariant:
 *   a function taking any `Int?` serves where one taking an `Int` is called.
 * - Its mark and its sendability are ordered by their qualifier orders (mark-orders.ts): a simple
 *   function serves where a live one is called, a sendable one where a plain one is.
 * - A parameter's passing (a reference against a value) and the arity, a pack against fixed
 *   parameters among it, are the same or unrelated: no value serves both ways.
 * - Asyncness is no position: an async function's type is the one giving a future (index.ts
 *   `FunctionType`), so its result relates it as any result does.
 *
 * It sits beside the representation because the algebra (../algebra/), below `variance/`, reads it.
 */

import { markOrder, type QualifierOrder, sendabilityOrder } from './mark-orders.ts';
import type { Variance } from './variance-lattice.ts';

/** How a form's values relate at one position, as the banner says. */
export type FormVariance =
  | { readonly kind: 'covariant' }
  | { readonly kind: 'contravariant' }
  | { readonly kind: 'ordered'; readonly order: QualifierOrder }
  | { readonly kind: 'same' };

const covariant: FormVariance = { kind: 'covariant' };
const contravariant: FormVariance = { kind: 'contravariant' };
const same: FormVariance = { kind: 'same' };

/** The positions of the structural forms, each with how it relates its values (the banner). */
export const formVariance = {
  /** A tuple's item, a shape's field. */
  item: covariant,
  parameter: contravariant,
  pack: contravariant,
  result: covariant,
  mark: { kind: 'ordered', order: markOrder },
  send: { kind: 'ordered', order: sendabilityOrder },
  /** Whether a parameter takes a reference (§7.3). */
  passing: same,
  /** How many parameters a function takes, and whether a pack ends them. */
  arity: same,
} as const satisfies Record<string, FormVariance>;

/**
 * A declaration's variance at one of its type parameters (§8.1) as a form's: a covariant argument
 * orders its instances as an item does, a contravariant one as a parameter does, and an invariant
 * one, or one a broken declaration doesn't give, relates them only where they are the same set.
 */
export function argumentVariance(variance: Variance | undefined): FormVariance {
  switch (variance) {
    case 'covariant':
      return covariant;
    case 'contravariant':
      return contravariant;
    default:
      return same;
  }
}
