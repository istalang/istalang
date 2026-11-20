/**
 * How the structural forms relate their values at each position (proposal 21, Rule 1, §6.4): the
 * one home of variance for tuples, shapes and function types, as a declaration's own variance is
 * its fixpoint's (../variance/variance.ts). Every reader goes through `childVariances` and
 * `sameArity`, so no other module lists a form's positions.
 *
 * - A tuple's items and a shape's fields are covariant: a tuple of `Int`s is a tuple of `Int?`s.
 * - A function type's parameters, its pack among them, are contravariant and its result covariant:
 *   a function taking any `Int?` serves where one taking an `Int` is called.
 * - Its mark and its sendability are ordered by their qualifier orders (mark-orders.ts): a simple
 *   function serves where a live one is called, a sendable one where a plain one is.
 * - A parameter's passing (a reference against a value) and the arity, a pack against fixed
 *   parameters among it, are the same or unrelated: no value serves both ways, so two function
 *   types relate only where they agree on them (`sameArity`).
 * - Asyncness is no position: an async function's type is the one giving a future (index.ts
 *   `FunctionType`), so its result relates it as any result does.
 *
 * It sits beside the representation because the algebra (../algebra/), below `variance/`, reads it.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AnonymousStructType, FunctionType, TupleType } from './index.ts';
import { markOrder, type QualifierOrder, sendabilityOrder } from './mark-orders.ts';
import { typeChildren } from './type-children.ts';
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

/** The positions of the structural forms holding types, each with how it relates its values. */
const formVariance = {
  /** A tuple's item, a shape's field. */
  item: covariant,
  parameter: contravariant,
  pack: contravariant,
  result: covariant,
  mark: { kind: 'ordered', order: markOrder },
  send: { kind: 'ordered', order: sendabilityOrder },
} as const satisfies Record<string, FormVariance>;

/** A form built from types: a tuple, a shape or a function type. */
export type StructuralForm = TupleType | AnonymousStructType | FunctionType;

/**
 * How `form` relates its values at each type it is built from, in `typeChildren`'s order
 * (type-children.ts), so a caller pairs the variances with the children of forms of `form`'s arity.
 */
export function childVariances(form: StructuralForm): readonly FormVariance[] {
  const variances = ownVariances(form);
  if (variances.length !== typeChildren(form).length) {
    unreachable(`A ${form.kind} type's variances and its parts disagree on their positions.`);
  }
  return variances;
}

/** `childVariances`, listed by the form's own positions. */
function ownVariances(form: StructuralForm): readonly FormVariance[] {
  switch (form.kind) {
    case 'tuple':
      return form.elements.map(() => formVariance.item);
    case 'anonymous':
      return form.fields.map(() => formVariance.item);
    default:
      return [
        ...form.parameters.map(() => formVariance.parameter),
        ...(form.pack === undefined ? [] : [formVariance.pack]),
        formVariance.result,
        formVariance.mark,
        formVariance.send,
      ];
  }
}

/**
 * Whether two function types take their parameters alike, the positions that are the same or
 * unrelated (the banner): as many, each by reference or by value alike, a pack ending both or
 * neither.
 */
export function sameArity(first: FunctionType, second: FunctionType): boolean {
  return (
    first.parameters.length === second.parameters.length &&
    first.parameters.every(
      (parameter, index) => parameter.reference === second.parameters[index]?.reference,
    ) &&
    (first.pack === undefined) === (second.pack === undefined)
  );
}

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
