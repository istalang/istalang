/**
 * How the structural forms relate their values at each position (proposal 21, Rule 1, §6.4): the
 * one home of variance for tuples, anonymous structs and function types, as a declaration's own
 * variance is its fixpoint's (../variance/variance.ts). Every reader goes through `formPositions`
 * (or `childVariances`, `functionSlots`) and `sameArity`, so no other module lists a form's
 * positions or which way one relates.
 *
 * - A tuple's items and an anonymous struct's fields are covariant: a tuple of `Int`s is a tuple of
 *   `Int?`s.
 * - A function type's parameters, its pack among them, are contravariant and its result covariant:
 *   a function taking any `Int?` serves where one taking an `Int` is called. A parameter taken by
 *   `&` is the same set, since the callee may write a value of its type back.
 * - Its mark and sendability are covariant (proposal 23, Rules 2 and 5): each is a set, of kinds or
 *   of what tethers it, so a simple function, `Never`, serves where a live one is called, and a
 *   sendable one where a plain one is. `Fn`'s prelude declaration writes the same variances, which
 *   a test holds equal (form-variance.test.ts).
 * - A parameter's passing (a reference against a value) and the arity, a pack against fixed
 *   parameters among it, are the same or unrelated: no value serves both ways, so two function
 *   types relate only where they agree on them (`sameArity`). A by-value parameter's words are
 *   ordered (type/functions/passing.ts): a function doing less with its argument serves where one
 *   doing more is called, so words relate as the parameter's own variance does not, covariantly
 *   (functions/passing.ts `wordsWithin`).
 * - Its context (proposal 24) is the same or unrelated: a function needing another context is
 *   fitted by a wrap building the one it needs (fitting/fit/conversions/), never part by part.
 * - Asyncness is no position: an async function's type is the one giving a future (index.ts
 *   `FunctionType`), so its result relates it as any result does.
 *
 * It sits beside the representation because the algebra (../algebra/), below `variance/`, reads it.
 */

import { type FunctionRole, functionSlots, orderedSlots } from './functions/function-slots.ts';
import type { AnonymousStructType, FunctionType, NominalType, TupleType, Type } from './index.ts';
import { typeChildren } from './type-children.ts';
import type { TypeRules } from './type-rules.ts';
import type { Variance } from './variance-lattice.ts';

/** How a form's values relate at one position, as the banner says. */
export type FormVariance =
  | { readonly kind: 'covariant' }
  | { readonly kind: 'contravariant' }
  | { readonly kind: 'same' }
  | { readonly kind: 'futureValue' };

const covariant: FormVariance = { kind: 'covariant' };
const contravariant: FormVariance = { kind: 'contravariant' };
const same: FormVariance = { kind: 'same' };
const futureValue: FormVariance = { kind: 'futureValue' };

/** The positions of the structural forms holding types, each with how it relates its values. */
const formVariance = {
  /** A tuple's item, an anonymous struct's field. */
  item: covariant,
  parameter: contravariant,
  /** A parameter taken by `&`, which the callee may write back. */
  reference: same,
  pack: contravariant,
  result: covariant,
  mark: covariant,
  send: covariant,
  /** A function's context, fitted by its own conversion (proposal 24), never part by part. */
  context: same,
} as const satisfies Record<FunctionRole | 'item', FormVariance>;

/** A form built from types: a tuple, an anonymous struct or a function type. */
export type StructuralForm = TupleType | AnonymousStructType | FunctionType;

/** What a position of a structural form is: an item or field, a parameter, the result, … */
export type FormRole = keyof typeof formVariance;

/** A position of a structural form: the type there, what it is, and how the form relates it. */
export interface FormPosition {
  readonly type: Type;
  readonly role: FormRole;
  readonly variance: FormVariance;
}

/** One child of a structural form with its language-defined variance. */
export function formPosition(role: FormRole, type: Type): FormPosition {
  return { type, role, variance: formVariance[role] };
}

/** A form's positions in the same order as its immediate type children. */
export function formPositions(form: StructuralForm): readonly FormPosition[] {
  if (form.kind !== 'function') {
    return typeChildren(form).map((type) => formPosition('item', type));
  }
  return orderedSlots(functionSlots(form, formPosition));
}

/** The variance of each immediate type child in structural order. */
export function childVariances(form: StructuralForm): readonly FormVariance[] {
  return formPositions(form).map(({ variance }) => variance);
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
      (parameter, index) => parameter.passing.kind === second.parameters[index]?.passing.kind,
    ) &&
    (first.pack === undefined) === (second.pack === undefined) &&
    (first.context === undefined) === (second.context === undefined)
  );
}

/**
 * How instances of `type`'s declaration relate at each argument, its declaration's variances read
 * as `argumentVariance` says, but for the one addition to them: a future's value (`awaitedOf`,
 * which knows the program's `Future` by entity) is invariant, yet a future of `Never`, which never
 * gives one, is a future of any value of its kind (proposal 21, Rule 14.6).
 */
export function argumentVariances(
  type: NominalType,
  rules: Pick<TypeRules, 'varianceOf' | 'awaitedOf'>,
): readonly FormVariance[] {
  const declared = rules.varianceOf(type.entity.declaration);
  const awaited = rules.awaitedOf(type);
  return type.arguments.map((argument, index) =>
    awaited?.value === argument && index === 0 ? futureValue : argumentVariance(declared[index]),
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
