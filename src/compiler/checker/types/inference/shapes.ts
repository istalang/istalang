/**
 * A struct literal's shape: the anonymous struct a `struct{…}` bounds its variable by, which gives no
 * type of its own (§5.2), so it gives way to the typed bounds beside it (§8.1 rule 3). Each stage
 * of inference reads that rule here: settling sets a shape aside beside a typed lower bound
 * (`givingLower`), a literal is told only what its typed siblings give (`typedBounds`), an
 * equality takes it whatever it is (system/bounding/bounds/index.ts), and a bound refusing it is
 * its literal's misfit, never a conflict (resolution/choosing/binding/applicability.ts). Its
 * literal is then built as what its variable settles to, reporting there what that type doesn't
 * take. An upper bound still refuses a shape it doesn't take, as it does any lower bound: a
 * lambda's `Never` result is kept out of a variable a shape bounds.
 *
 * A bound strength weaker than advice was tried for this (variable-bounds.ts `strengths`) and
 * rejected: strengths decide what a bound being added is checked against, and a shape must still
 * be checked by an upper bound, both to refuse it and to bound what its fields hold.
 */

import type { Bound, LowerBound, VariableBounds } from './variable-bounds.ts';

/** Whether `bound` is a struct literal's shape, which a struct it settles to may take (§5.2). */
export function isAnonymousStruct(bound: Bound | LowerBound): boolean {
  return 'isAnonymousStruct' in bound && bound.isAnonymousStruct;
}

/** Whether a shape bounds `bounds`' variable from below. */
export function hasShape(bounds: VariableBounds): boolean {
  return bounds.lower.some(isAnonymousStruct);
}

/** `bounds` without the shapes, which give no type of their own (`isAnonymousStruct`). */
export function typedBounds(bounds: VariableBounds): VariableBounds {
  return { ...bounds, lower: bounds.lower.filter((bound) => !isAnonymousStruct(bound)) };
}

/** `bounds` as settling reads them: shapes only where no typed lower bound stands beside them. */
export function givingLower(bounds: VariableBounds): VariableBounds {
  const typed = typedBounds(bounds);
  return typed.lower.length === 0 ? bounds : typed;
}
