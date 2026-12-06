/** What a resolved call requires of its type arguments, and where each requirement comes from. */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { AnyType, TraitBound, Type } from '../../types/type/index.ts';

/**
 * Which required function a requirement call calls: one a trait bound requires, one a trait
 * requires that a union meets through its members, or one a computed type's bound requires.
 */
export type RequirementOrigin =
  | TraitBoundRequirement
  | MembersRequirement
  | ComputedRequirement
  | KeyedRequirement;

/**
 * The `member`-th function of the trait of `traitBound`, a trait bound on `on`, a type parameter or
 * an `any` type, as `on` meets it: named by itself, never by its position among `on`'s, since an
 * instantiation of an `any` type drops a trait bound the others now imply.
 */
export interface TraitBoundRequirement {
  readonly kind: 'traitBound';
  readonly on: TypeBinder | AnyType;
  readonly traitBound: TraitBound;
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

/**
 * The `member`-th function of the trait of `through`, one visible at the call, called on `on`, a
 * type read from a known struct by a key not known yet (§5.2): one of several types per
 * instantiation, every one meeting the trait, which checking judges where the call is chosen, not
 * a bound. It closes as a computed type's does: each instantiation makes `on` one of them, and the
 * witness is that type's own, chosen then.
 */
export interface KeyedRequirement {
  readonly kind: 'keyed';
  /** Such a type, or, closed inside an instance that makes it known in part, what it became. */
  readonly on: Type;
  readonly through: AnyType;
  readonly member: number;
}
