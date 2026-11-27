/** What a resolved call requires of its type arguments, where each requirement comes from, and the witness calls meeting them. */

import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { AnyType, Constraint, Type } from '../../types/type/index.ts';
import { functionCallsWithin } from './call-walks.ts';
import type { FunctionCall, Witnesses } from './resolved-call.ts';

/**
 * Which required function a requirement call calls: one a constraint requires, one a trait
 * requires that a union meets through its members, or one a computed type's bound requires.
 */
export type RequirementOrigin = ConstraintRequirement | MembersRequirement | ComputedRequirement;

/**
 * The `member`-th function of the trait of `constraint`, a constraint on `on`, a type parameter or
 * an `any` type, as `on` meets it: named by itself, never by its position among `on`'s, since an
 * instantiation of an `any` type drops a constraint the others now imply.
 */
export interface ConstraintRequirement {
  readonly kind: 'constraint';
  readonly on: TypeParameter | AnyType;
  readonly constraint: Constraint;
  readonly member: number;
}

/**
 * The `member`-th function of the trait of `through`, called on a value of `on`, a union whose
 * members each meet it, as a value of `through` would be (§6): the function of whichever member
 * the value is. `through` is the trait as `any` takes it, `any(Stringable)`, so each member reads
 * it alike; `on` is the union, or the one type an instantiation's substitution collapsed it into.
 * `on` may be a meet over a type not known yet too (proposal 21, Rule 6), whose instance meets the
 * trait as a union's member does, through its variance if need be, and is called alike.
 */
export interface MembersRequirement {
  readonly kind: 'members';
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
}

/**
 * The `member`-th function of the trait of `through`, called on `on`, a type only an instantiation
 * decides: one computed from types not known yet (`T.Data`, §5.2; `S["meta"]`, §8.1), which meets
 * the trait as its bound or its struct constraint's entry says, or a difference over one, which
 * meets a derived trait by its form (`T - None`). `through` is the trait as `any` takes it. Each
 * instantiation makes `on` known, and the witness is that type's own, chosen then (coherent, §8.2).
 */
interface ComputedRequirement {
  readonly kind: 'computed';
  /** Such a type, or, closed inside an instance that makes it known in part, what it became. */
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
}

/** Every call of a declared function `witnesses` make, nested ones included. */
export function witnessCallsOf(witnesses: Witnesses): readonly FunctionCall[] {
  return [...witnesses.values()].flat(2).flatMap(functionCallsWithin);
}
