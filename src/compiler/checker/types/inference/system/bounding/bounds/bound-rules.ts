/**
 * What the bound store (./index.ts) asks of the system it serves: how types fit and relate, and
 * whether a refused use is a local's, so the store holds bounds and their agreement alone, the
 * relating its system's (../../rules.ts `boundRulesOf`).
 */

import type { TypedProducer } from '../../../../fitting/producer.ts';
import type { OpenKey, Type } from '../../../../type/index.ts';
import type { BoundUse, LowerBound } from '../../../variable-bounds.ts';
import type { BoundsRelating } from './bound-pairs.ts';

/** What checking bounds against each other needs. */
export interface BoundRules {
  /** Whether a value of `found` fits where `expected` is. */
  readonly fits: (producer: TypedProducer, expected: Type) => boolean;
  /**
   * Whether `target`, a struct its fields give, takes a struct literal of `anonymousStruct` (§5.2).
   */
  readonly takesAnonymousStruct: (target: Type, anonymousStruct: Type) => boolean;
  /** Whether `first` and `second` are the same type. */
  readonly same: (first: Type, second: Type) => boolean;
  /** Whether `type` mentions a parameter still to be found. */
  readonly isOpen: (type: Type) => boolean;
  /**
   * Whether `use`, which `variable` refuses, is noted as a refused use of a body's local rather than
   * failing (../binding.ts `notesRefused`), handed on to it or made on it.
   */
  readonly notesRefused: (variable: OpenKey, use: BoundUse) => boolean;
  /** A lower bound handed to `variable` by one below it, as it fills it (../binding.ts `handed`). */
  readonly handed: (variable: OpenKey, bound: LowerBound) => LowerBound;
  /**
   * The types each value `variable` is given is matched against, holding variables, as its call's
   * conditions say (../../../settling/condition-bounds.ts).
   */
  readonly matchedAgainst: (variable: OpenKey) => readonly Type[];
  /**
   * Whether a value of `found` fits `expected`, either mentioning a parameter still to be found,
   * bounding what they mention as a match of `relating`'s role would; undoing what it bound when
   * not.
   */
  readonly constrain: (found: Type, expected: Type, relating: BoundsRelating) => boolean;
  /** Whether `first` and `second` are the same type, equating what either mentions likewise. */
  readonly equate: (first: Type, second: Type, relating: BoundsRelating) => boolean;
  /**
   * Whether a struct literal of `anonymousStruct` builds `target`, a struct (§5.2), its fields
   * bounding what either mentions as `constrain` does.
   */
  readonly constrainAnonymousStruct: (
    target: Type,
    anonymousStruct: Type,
    relating: BoundsRelating,
  ) => boolean;
}
