/** Conformance’s root goals: what the program’s checker asks a type to meet. */

import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { Witness } from '../surface/calls/resolved-call.ts';
import type { Answer } from '../types/type/answers.ts';
import type { Condition, Shape } from '../types/type/conditions/conditions.ts';
import type { Shortfall } from '../types/type/conditions/shortfalls.ts';
import type { TraitBound, Type } from '../types/type/index.ts';
import type { CheckerContext } from './context.ts';
import type { UseSite } from './use-site.ts';

/** A trait goal asked at the root of a witness search: `type` meeting `traitBound`. */
export interface TraitGoal {
  readonly type: Type;
  readonly traitBound: TraitBound;
  /** Whether only calls on the type's values need it: a union's, through its members (§8.2). */
  readonly onValues: boolean;
}

/**
 * A function `traitBound`'s trait requires, whose declared witness for `type` a witness search
 * looked for (§8.2).
 */
export interface SoughtWitness {
  readonly type: Type;
  readonly traitBound: TraitBound;
  readonly required: FunctionDeclaration;
}

/**
 * Goals asked at the root of a witness search (resolution/conformance/conformance.ts): a trait goal
 * is searched once per program, since meeting is the same wherever it is asked (§8.2;
 * resolution/conformance/witnesses/root-goals.ts). A condition is judged afresh per ask by `meets`,
 * its traits through those kept goals; through `meets` and `asking`, a layer beneath conformance
 * reaches that judge.
 */
export interface RootGoals {
  /** The witness of every function `goal`'s trait requires, or the failure reported. */
  readonly witnesses: (site: UseSite, goal: TraitGoal) => readonly Witness[] | Failure;
  /**
   * Whether `subject` meets `condition`, judged at `site` as a probe does, reporting nothing; not
   * yet while that depends on a type not known yet.
   */
  readonly meets: (site: UseSite, subject: Type, condition: Condition) => Answer;
  /** How `meets` asks at `site`: traits as the kept goals, active goals in a search of its own. */
  readonly asking: (site: UseSite) => Asking;
}

/**
 * How a search asks what the condition model can't judge alone (resolution/meets/), in its
 * checker: whether a type meets a trait, failing as `endless` where the search ran into its depth
 * bound, and which goals are active on its stack.
 */
export interface Asking {
  readonly checker: CheckerContext;
  /** The witnesses of `type` meeting the trait `traitBound` names, or why it doesn't. */
  readonly trait: (type: Type, traitBound: TraitBound) => readonly Witness[] | Failure;
  /**
   * Runs `step`, what `type` lacks to meet `goal`, a trait or a shape, through its parts, with that
   * goal marked active; nothing lacking when it is reached again while still active.
   */
  readonly enter: (
    type: Type,
    goal: TraitBound | Shape,
    step: () => Shortfall | undefined,
  ) => Shortfall | undefined;
}

/**
 * Why a search failed, after reporting it at its use site: `endless` when a witness search reached
 * the depth bound, which every level up reports as such, and `failed` for any other cause.
 */
export type Failure = 'failed' | 'endless';

/** Whether `outcome` is a failure rather than what was found. */
export function isFailure<Found>(outcome: Found | Failure): outcome is Failure {
  return outcome === 'failed' || outcome === 'endless';
}
