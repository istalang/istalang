/** Conformance’s root goals: what the program’s checker asks a trait or a struct constraint to meet. */

import type { ResolvedCall } from '../surface/calls/resolved-call.ts';
import type { StructConstraintModel } from '../types/type/fields/struct-constraint-model.ts';
import type { Constraint, Type } from '../types/type/index.ts';
import type { UseSite } from './use-site.ts';

/** A trait goal asked at the root of a witness search: `type` meeting `constraint`. */
export interface TraitGoal {
  readonly type: Type;
  readonly constraint: Constraint;
  /** Whether only calls on the type's values need it: a union's, through its members (§8.2). */
  readonly onValues: boolean;
}

/**
 * A struct goal asked at the root of a witness search: `type` meeting the struct constraint
 * `model`.
 */
export interface StructGoal {
  readonly type: Type;
  readonly model: StructConstraintModel;
}

/**
 * Goals asked at the root of a witness search (resolution/conformance/conformance.ts), each
 * searched once per program, since meeting is the same wherever it is asked (§8.2;
 * resolution/conformance/witnesses/root-goals.ts).
 */
export interface RootGoals {
  /** The witness of every function `goal`'s trait requires; undefined after reporting why not. */
  readonly witnesses: (site: UseSite, goal: TraitGoal) => readonly ResolvedCall[] | undefined;
  /** Whether `goal` is met, reported at `site` when it isn't. */
  readonly structMet: (site: UseSite, goal: StructGoal) => boolean;
}
